import { bytes, concat, Reader, readU16, readU32, u16le, u32le } from "./bytes";
import { crc32 } from "./crypto";
import { Emitter } from "./emitter";
import { Endpoint, type Log, type Session } from "./session";

/** Abruf gespeicherter Werte. Die Steuerung läuft über den Dienst 004b, die Daten kommen auf 0005. */
export const HistoryType = { MINUTES: 1, WORKOUT: 5, WORKOUT_DETAIL: 6, STRESS: 19, SPO2: 37, TEMPERATURE: 46, BREATH: 56, RESTING: 58, EFFECT: 59, SLEEP: 72, HRV: 73 } as const;
const START = 1, TRANSFER = 2, ACK = 3;
const OK = 1, FAILED = 4, GAP = 6, BAD_CRC = 8, INFLATE_FAILED = 13, BAD_SIZE = 14;
const TIMEOUT = 20_000, TRAILING = 300;
/** Auf dem Strap ist noch ein Abruf offen, etwa weil die App mittendrin beendet wurde. Danach wird abgeschlossen und nach diesen Pausen neu gefragt. */
const STILL_OPEN = 5, PAUSES = [500, 2000, 5000];

export class HistoryError extends Error {
  constructor(readonly code: number, message: string) { super(message); }
}

/** Ortszeit mit Versatz in Viertelstunden, wie der Strap sie erwartet. */
export function encodeTime(epoch: number): Uint8Array {
  const d = new Date(epoch * 1000);
  return concat(u16le(d.getFullYear()), bytes(d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds(), Math.trunc(-d.getTimezoneOffset() / 15) & 0xff));
}

/** Gegenstück zu `encodeTime`, für die Startzeit eines Blocks. */
export function decodeTime(b: Uint8Array): number {
  const r = new Reader(b);
  const utc = Date.UTC(r.u16(), r.u8() - 1, r.u8(), r.u8(), r.u8(), r.u8()) / 1000;
  return utc - r.s8() * 900;
}

async function inflate(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Rohdaten mit der Startzeit und der Größenangabe des Straps, je nach Art Byte oder Datensätze. */
export type Block = { data: Uint8Array; time: number; size: number };

type Event = { data: Uint8Array } | { control: Uint8Array };

export class History {
  constructor(private readonly session: Session, private readonly packets: Emitter<Uint8Array>, private readonly log: Log = () => {}) {}

  private async command(payload: Uint8Array) {
    return this.session.request(Endpoint.HISTORY, payload, (p) => p.length >= 3 && p[0] === 0x10 && p[1] === payload[0], TIMEOUT);
  }

  /** Der Strap kann immer nur einen Abruf. Wer dazukommt, wartet, bis der laufende bestätigt ist. */
  private turn: Promise<unknown> = Promise.resolve();
  /** Ein Block ab `since`, oder null, wenn es nichts Neueres gibt. */
  fetch(type: number, since: number): Promise<Block | null> {
    const job = this.turn.then(() => this.patient(type, since));
    this.turn = job.catch(() => {});
    return job;
  }
  private async patient(type: number, since: number): Promise<Block | null> {
    for (const pause of PAUSES) {
      try { return await this.once(type, since); } catch (e) {
        if (!(e instanceof HistoryError) || e.code !== STILL_OPEN) throw e;
        this.log("Auf dem Strap war noch ein Abruf offen, neuer Versuch");
        await new Promise((ok) => setTimeout(ok, pause));
      }
    }
    return this.once(type, since);
  }

  /** Jeder Abruf endet mit einer Bestätigung, auch ein gescheiterter. */
  private async once(type: number, since: number): Promise<Block | null> {
    let code = OK;
    try {
      const start = await this.command(concat(bytes(START, type), encodeTime(since), bytes(1)));
      if (start[2] !== OK) throw new HistoryError(start[2], `Strap lehnt Abruf ab (Status ${start[2]})`);
      if (start.length < 15) throw new HistoryError(FAILED, "Antwort auf den Abruf zu kurz");
      const size = readU32(start, 3);
      if (size === 0) return null;
      return { data: await this.transfer(size, start[15] === 1), time: decodeTime(start.slice(7, 15)), size };
    } catch (e) {
      code = e instanceof HistoryError ? e.code : FAILED;
      throw e;
    } finally {
      // Ohne diese Bestätigung verweigert der Strap jeden weiteren Abruf. `03 01` löscht laut unstrap nichts.
      await this.command(bytes(ACK, code)).catch(() => this.log("Abschluss des Abrufs nicht bestätigt"));
    }
  }

  private async transfer(size: number, compressed: boolean): Promise<Uint8Array> {
    const queue: Event[] = [];
    const wake = new Emitter<null>();
    const push = (e: Event) => { queue.push(e); wake.emit(null); };
    const offs = [
      this.packets.on((data) => push({ data })),
      this.session.on(Endpoint.HISTORY, (control) => push({ control })),
    ];
    const take = async (ms: number) => {
      if (!queue.length) await wake.next(() => true, ms, "Datenpaket").promise;
      return queue.shift()!;
    };
    const parts: Uint8Array[] = [];
    let last = -1, previous: Uint8Array | null = null;
    const add = (p: Uint8Array) => {
      if (!p.length) return;
      if (p[0] === last && previous && p.length === previous.length && p.every((v, i) => v === previous![i])) return;
      if (p[0] !== ((last + 1) & 0xff)) throw new HistoryError(GAP, `Paket fehlt, nach ${last} kam ${p[0]}`);
      last = p[0];
      previous = p;
      parts.push(p.slice(1));
    };
    try {
      await this.session.send(Endpoint.HISTORY, bytes(TRANSFER));
      let end: Uint8Array | null = null;
      while (!end) {
        const e = await take(TIMEOUT);
        if ("data" in e) add(e.data);
        else if (e.control[0] === 0x10 && e.control[1] === TRANSFER) end = e.control;
      }
      // Die letzten Datenpakete können knapp nach der Endemeldung eintreffen.
      const until = Date.now() + TRAILING;
      while (Date.now() < until) {
        const e = await take(until - Date.now()).catch(() => null);
        if (!e) break;
        if ("data" in e) add(e.data);
      }
      const raw = concat(...parts);
      this.log(`${parts.length} Pakete, ${raw.length} Byte, längstes Paket ${Math.max(0, ...parts.map((p) => p.length + 1))}`);
      if (end[2] !== OK || end.length !== 7) throw new HistoryError(end[2] === STILL_OPEN ? STILL_OPEN : FAILED, `Übertragung endete mit Status ${end[2]}`);
      if (readU32(end, 3) !== crc32(raw)) throw new HistoryError(BAD_CRC, "Prüfsumme der Daten stimmt nicht");
      const payload = compressed ? await inflate(raw).catch(() => { throw new HistoryError(INFLATE_FAILED, "Daten nicht entpackbar"); }) : raw;
      if (payload.length < size) throw new HistoryError(BAD_SIZE, `Nur ${payload.length} von ${size} Byte erhalten`);
      return payload;
    } finally {
      offs.forEach((off) => off());
    }
  }

  /** Alle Datensätze ab `since`. `parse` liefert zu jedem seine Zeit, damit es danach weitergeht. */
  async all<T extends { time: number }>(type: number, since: number, parse: (b: Uint8Array, block: Block) => T[]): Promise<T[]> {
    const out: T[] = [];
    let cursor = since;
    for (let i = 0; i < 30; i++) {
      const block = await this.fetch(type, cursor);
      const records = block ? parse(block.data, block) : [];
      const newest = Math.max(...records.map((r) => r.time));
      // Liest noch eine App vom Strap, kann ihre Antwort hier landen. Als falsche Art gelesen ergibt sie unmögliche Zeiten.
      if (records.length && newest > Date.now() / 1000 + 86400) throw new HistoryError(FAILED, "Antwort gehört zu einem anderen Abruf");
      if (!records.length || newest < cursor) break;
      out.push(...records);
      cursor = newest + 1;
    }
    return out;
  }

  /** Was der Strap je Nacht selbst ausrechnet. Ein eigener Dienst, der alle Tage ab `since` auf einmal schickt. Nur lesen: `08`. */
  async readiness(since: number): Promise<Readiness[]> {
    if (!this.session.has(Endpoint.READINESS)) return [];
    return parseReadiness(await this.session.request(Endpoint.READINESS, concat(bytes(8), u32le(since)), (p) => p[0] === 9, TIMEOUT));
  }

  /** Minutenreihen: Jeder Datensatz ist eine Minute ab der Startzeit des Blocks. */
  async series<T extends { time: number }>(type: number, since: number, parse: (block: Block) => { records: T[]; minutes: number }): Promise<T[]> {
    const out: T[] = [];
    let cursor = since, previous = -Infinity;
    for (let i = 0; i < 60; i++) {
      const block = await this.fetch(type, cursor);
      if (!block || block.time <= previous) break;
      previous = block.time;
      const { records, minutes } = parse(block);
      out.push(...records);
      const next = block.time + minutes * 60;
      if (!minutes || next <= cursor || next > Date.now() / 1000) break;
      cursor = next;
    }
    return out;
  }
}

export type StageKind = "wach" | "leicht" | "tief" | "rem";
export type Stage = { kind: StageKind; start: number; end: number };
export type Night = {
  time: number; start: number; end: number; stages: Stage[]; score: number | null; heartRate: number | null;
  minutes: { tief: number; leicht: number; rem: number | null; wach: number };
};
export type SleepRecord = { time: number; night: Night | null };

export const SLEEP_BYTES = 594;
const KIND: Record<number, StageKind> = { 4: "leicht", 5: "tief", 7: "wach", 8: "rem" };

function sleepRecord(b: Uint8Array): SleepRecord {
  const r = new Reader(b);
  const time = r.u32(), belongs = r.u32(), version = r.u8(), hasMain = r.u8() === 1;
  r.pos = 12;
  const mainEnd = r.s16();
  r.pos = 18;
  const hasRem = r.u8() === 1;
  r.pos = 21;
  const heartRate = r.u8(), score = r.u8();
  r.pos = 84;
  const count = Math.min(50, Math.max(0, r.s8()));
  r.pos = 86;
  const raw = Array.from({ length: count }, () => ({ start: r.s16(), stop: r.s16(), kind: KIND[r.u8()] ?? "leicht" })).filter((s) => s.stop >= s.start);
  r.pos = 586;
  const [rem, leicht, tief, wach] = [r.s16(), r.s16(), r.s16(), r.s16()];
  if (!hasMain || !raw.length) return { time, night: null };

  // Zeiten sind Minuten ab Mitternacht des Vortags. Der Tag ergibt sich aus `belongs` plus zwei Stunden.
  const day = new Date((belongs + 7200) * 1000);
  const midnight = new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime() / 1000;
  const at = (minute: number) => midnight + (minute - 1440) * 60;
  const lastStop = raw[raw.length - 1].stop + 1;
  const endMinute = version === 0 ? mainEnd + 1 : mainEnd;
  const start = at(raw[0].start), end = at(endMinute > raw[0].start ? endMinute : lastStop);
  if (end <= start || end - start > 20 * 3600) return { time, night: null };
  return {
    time,
    night: {
      time, start, end, score: score >= 1 && score <= 100 ? score : null, heartRate: heartRate >= 30 && heartRate <= 220 ? heartRate : null,
      stages: raw.map((s) => ({ kind: s.kind, start: at(s.start), end: at(s.stop + 1) })),
      minutes: { tief, leicht, rem: hasRem ? rem : null, wach },
    },
  };
}

const split = (b: Uint8Array, size: number) => Array.from({ length: Math.floor(b.length / size) }, (_, i) => b.subarray(i * size, (i + 1) * size));

export const parseSleep = (b: Uint8Array): SleepRecord[] => split(b, SLEEP_BYTES).map(sleepRecord);
/** `day` ist Mitternacht des Tages, an dem man aufgewacht ist. */
export type Readiness = { day: number; score: number | null; hrv: number | null; rhr: number | null };
export function parseReadiness(b: Uint8Array): Readiness[] {
  if (b.length < 3 || b[0] !== 9 || (b[1] !== 0 && b[1] !== 2)) throw new Error("Nachtwerte des Straps nicht lesbar");
  if (b[1] === 2) return [];
  return split(b.subarray(3), 44).slice(0, b[2]).map((x) => ({
    day: readU32(x, 0), hrv: x[10] >= 5 && x[10] <= 200 ? x[10] : null, rhr: x[11] >= 25 && x[11] <= 220 ? x[11] : null, score: x[15] <= 100 ? x[15] : null,
  }));
}
/** Ein Ruhepuls je Tag. */
export const parseResting = (b: Uint8Array) => split(b, 6).map((x) => ({ time: readU32(x, 0), value: x[5] })).filter((x) => x.value >= 25 && x.value <= 220);
export const parseHrv = (b: Uint8Array) => split(b, 6).map((x) => ({ time: readU32(x, 0), rmssd: x[5] }));

export const parseBreath = (b: Uint8Array) => split(b, 8).map((x) => ({ time: readU32(x, 0), value: x[5] })).filter((x) => x.value >= 5 && x.value <= 40);

/**
 * Einzelmessungen des Sauerstoffs, bei Tag und Nacht. Dieselbe Reihe zeigt Zepp. Die eigene Schlafreihe (Art 38) ist unbrauchbar, sie nennt fast immer 100 %.
 * Je nach Fassung steht ein Versionsbyte davor, erkennbar an der Zeit dahinter. Das oberste Bit sagt nur, ob der Strap von selbst gemessen hat.
 */
export function parseSpo2(b: Uint8Array, block: Block) {
  const near = (at: number) => b.length >= at + 4 && Math.abs(readU32(b, at) - block.time) <= 2 * 86400;
  const version = (b[0] === 1 || b[0] === 2) && near(1) && !near(0) ? b[0] : 0;
  return split(version ? b.subarray(1) : b, version === 2 ? 65 : 5).map((x) => ({ time: readU32(x, 0), value: x[4] & 0x7f })).filter((x) => x.value >= 80 && x.value <= 100);
}

export type Minute = { time: number; hr: number | null; steps: number; worn: boolean };
/** 8 Byte je Minute. Die Größenangabe zählt hier Datensätze; ältere Fassungen kämen mit 4 Byte aus. */
export function parseMinutes({ data, time, size }: Block): { records: Minute[]; minutes: number } {
  const width = size > 0 && data.length / size === 4 ? 4 : 8;
  const rows = split(data, width);
  const records = rows.flatMap((x, i) => {
    if (x.every((v) => v === 0xff)) return []; // Diese Minute hat der Strap noch nicht geschrieben.
    const mode = x[0] & 0x0f, hr = x[3] >= 30 && x[3] <= 220 ? x[3] : null;
    return [{ time: time + i * 60, hr, steps: x[2] <= 250 ? x[2] : 0, worn: mode !== 3 && mode !== 6 }];
  });
  return { records, minutes: rows.length };
}

/** Stress, ein Byte je Minute von 0 bis 100. 0xFF heißt keine Messung. */
export const parseStress = ({ data, time }: Block) => ({ records: Array.from(data).flatMap((v, i) => (v <= 100 ? [{ time: time + i * 60, value: v }] : [])), minutes: data.length });

/** Hauttemperatur je Minute in Grad. Abgelegt misst der Strap die Raumluft, das fällt über die Grenzen heraus. */
export function parseTemperature({ data, time }: Block) {
  const rows = split(data, 8), records = rows.flatMap((x, i) => {
    const c = ((readU16(x, 2) << 16) >> 16) / 100;
    return c >= 20 && c <= 42 ? [{ time: time + i * 60, value: c }] : [];
  });
  return { records, minutes: rows.length };
}

/** Der Strap schickt einen Tag mehrmals, solange er ihn ergänzt. Der neueste Eintrag gilt. */
export const lastNight = (records: SleepRecord[]): Night | null =>
  records.reduce<Night | null>((best, { night }) => (night && (!best || night.end > best.end || (night.end === best.end && night.time >= best.time)) ? night : best), null);

/** Mittlere HRV der Nacht, null ohne Messung. */
export function nightHrv(samples: { time: number; rmssd: number }[], night: Night): number | null {
  const v = samples.filter((s) => s.time >= night.start && s.time <= night.end && s.rmssd > 0 && s.rmssd < 255).map((s) => s.rmssd);
  return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null;
}
