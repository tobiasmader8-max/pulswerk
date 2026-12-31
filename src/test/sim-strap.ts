import { generateKeyPair, sharedSecret } from "../strap/b163";
import { bytes, concat, equal, readU16, readU32, u16le, u32le } from "../strap/bytes";
import { aesEncrypt, ChannelCipher, crc32 } from "../strap/crypto";
import { Emitter } from "../strap/emitter";
import { encodeTime, SLEEP_BYTES } from "../strap/history";
import { Endpoint, type StrapLink } from "../strap/session";
import { buildChunks, Flag, Reassembler } from "../strap/transport";

/** Erfundener Schlüssel, nur für Tests. */
export const TEST_KEY = "3c4a6f0e9b1d22e7a8c5f01b6d9e4a77";

export function sleepRecord(o: { time: number; belongs: number; stages: [number, number, number][]; main?: boolean; version?: number; end?: number }): Uint8Array {
  const b = new Uint8Array(SLEEP_BYTES), v = new DataView(b.buffer);
  v.setUint32(0, o.time, true);
  v.setUint32(4, o.belongs, true);
  b[8] = o.version ?? 2;
  b[9] = o.main === false ? 0 : 1;
  v.setInt16(10, o.stages[0]?.[0] ?? 0, true);
  v.setInt16(12, o.end ?? (o.stages.at(-1)?.[1] ?? 0) + 1, true);
  b[18] = b[19] = 1;
  b[21] = 58;
  b[22] = 84;
  b[84] = o.stages.length;
  const sum: Record<number, number> = {};
  o.stages.forEach(([start, stop, type], i) => {
    v.setInt16(86 + i * 5, start, true);
    v.setInt16(88 + i * 5, stop, true);
    b[90 + i * 5] = type;
    sum[type] = (sum[type] ?? 0) + stop - start + 1;
  });
  [8, 4, 5, 7].forEach((type, i) => v.setInt16(586 + i * 2, sum[type] ?? 0, true));
  return b;
}

/** Nachtwerte des Straps, 44 Byte je Tag. */
export function readinessRecord(day: number, hrv: number, rhr: number, score: number) {
  const b = new Uint8Array(44).fill(255);
  b.set(u32le(day)); b.set(u32le(day + 25000), 4); b[8] = 4; b[9] = 0; b[10] = hrv; b[11] = rhr; b[15] = score;
  return b;
}
/** Eine Minute: Zustand, Schritte, Puls. */
export const minuteRecord = (hr: number, steps = 0, mode = 0x70) => bytes(mode, 10, steps, hr, 5, 0, 0, 0);
export const temperatureRecord = (celsius: number) => concat(u16le(2500), u16le(Math.round(celsius * 100)), bytes(0, 0, 0, 0));
export const hrvRecord = (time: number, rmssd: number) => concat(u32le(time), bytes(4, rmssd));

const varint = (v: number): number[] => (v < 128 ? [v] : [(v % 128) | 128, ...varint(Math.floor(v / 128))]);
const field = (n: number, body: number[]) => [...varint(n * 8 + 2), ...varint(body.length), ...body];
const int = (n: number, v: number) => [...varint(n * 8), ...varint(v)];
/** Kurzfassung und Verlauf eines Trainings. Der Puls läuft wie beim echten Strap über das Ende hinaus. */
export function workoutRecord(o: { start: number; type: number; seconds: number; active?: number; kcal?: number; meters?: number; hr: (second: number) => number; version?: number; /** Trainingseffekt aerob, anaerob und VO₂max. */ effect?: [number, number, number]; zones?: { limits: number[]; seconds: number[]; packed?: boolean } }) {
  const list = (n: number, v: number[]) => (o.zones?.packed ? field(n, v.flatMap(varint)) : v.flatMap((x) => int(n, x)));
  const f32 = (v: number) => new Uint8Array(new Float32Array([v]).buffer);
  const meters = o.meters === undefined ? [] : field(4, [0x0d, ...new Uint8Array(new Float32Array([o.meters]).buffer)]);
  const summary = bytes(0, o.version ?? 0x80, ...field(1, [0x32, 0x2e, 0x31]), ...field(2, int(1, o.start)), ...field(3, [...int(1, o.type), ...int(2, 1)]), ...meters, ...field(7, [...int(1, o.seconds), ...int(2, o.active ?? o.seconds)]), ...(o.kcal ? field(16, int(1, o.kcal)) : []), ...(o.zones ? field(22, [...int(1, 1), ...list(2, o.zones.limits), ...list(3, o.zones.seconds)]) : []), ...(o.effect ? field(21, [0x25, ...f32(o.effect[0]), 0x2d, ...f32(o.effect[1]), ...int(7, o.effect[2])]) : []));
  const nodes: Uint8Array[] = [];
  for (let s = 0; s < o.seconds + 180; s++) {
    if (s % 30 === 0) { const ms = (o.start + s) * 1000; nodes.push(bytes(1, 12, 0, 0, 0, 0), u32le(ms % 2 ** 32), u32le(Math.floor(ms / 2 ** 32)), bytes(0x1f, 1, 0x81, 2, 9, 9)); }
    nodes.push(bytes(8, 3), u16le((s % 30) * 1000), bytes(o.hr(s)));
  }
  return { start: o.start, summary, detail: concat(...nodes) };
}

/** Die Geräteseite des Protokolls: Version, Dienste, Anmeldung, Akku, Puls und Verlauf. */
export class SimStrap implements StrapLink {
  readonly control = new Emitter<Uint8Array>();
  readonly data = new Emitter<Uint8Array>();
  readonly history = new Emitter<Uint8Array>();
  records: Record<number, Uint8Array[]> = {};
  /** Minutenreihen: 8 Byte je Minute ab `from`. */
  series: Record<number, { from: number; rows: Uint8Array[] }> = {};
  readiness: Uint8Array[] = [];
  workouts: { start: number; summary: Uint8Array; detail: Uint8Array }[] = [];
  /** Trainingseffekt je Aktivität: Ende, letzte gültige VO₂max und die aus der Einheit. */
  effects: { end: number; last?: number; own?: number }[] = [];
  phoneAcks = 0;
  received: { endpoint: number; payload: Uint8Array; flags: number }[] = [];
  /** Störungen zum Ausprobieren */
  loseNextEncrypted = false;
  dropPacket = -1;
  refuseLive = false;
  /** So oft lehnt er einen Abruf noch ab, weil ein früherer offen ist. */
  stubborn = 0;

  private readonly keys = generateKeyPair();
  private readonly challenge = Uint8Array.from({ length: 16 }, (_, i) => i * 5 + 1);
  private pending: ChannelCipher | null = null;
  private cipher: ChannelCipher | null = null;
  private session = 0;
  private flags = 0;
  private outbox: [number, Uint8Array][] = [];
  private open: { block: Uint8Array } | null = null;

  constructor(private readonly key: Uint8Array) {}

  private readonly reassembler = new Reassembler({
    known: () => true,
    decrypt: (id, d, n) => this.cipher!.decrypt(id, d, n),
    message: (m) => { this.received.push({ ...m, flags: this.flags }); this.respond(m.endpoint, m.payload); },
  });

  async writeControl(d: Uint8Array) {
    if (d.length > 20) throw new Error("Paket größer als 20 Byte");
    if (d.length === 1 && d[0] === 1) return this.control.emit(bytes(2, 2, 1));
    this.flags = d[1];
    const ack = this.reassembler.accept(d);
    if (ack) {
      if (this.loseNextEncrypted && this.flags & Flag.ENCRYPTED && this.flags & Flag.LAST) { this.loseNextEncrypted = false; ack[3] = 3; }
      this.control.emit(ack);
    }
    this.flush();
  }

  async writeData() { this.phoneAcks++; }

  push(endpoint: number, payload: Uint8Array) { this.outbox.push([endpoint, payload]); this.flush(); }

  private flush() {
    for (let m; (m = this.outbox.shift()); ) {
      const [endpoint, payload] = m, sessionId = this.session++ & 0xff, enc = endpoint === Endpoint.BATTERY || endpoint === Endpoint.WORKOUT ? this.cipher : null;
      for (const c of buildChunks({ endpoint, sessionId, data: enc ? enc.encrypt(sessionId, payload) : payload, plainLength: payload.length, encrypted: !!enc }))
        this.data.emit(c);
    }
  }

  private respond(endpoint: number, p: Uint8Array) {
    const reply = (...b: number[]) => this.outbox.push([endpoint, bytes(...b)]);
    if (endpoint === Endpoint.SERVICES) {
      const list: [number, number][] = [[0, 0], [0x15, 0], [0x19, 1], [0x1d, 0], [0x29, 1], [0x48, 0], [0x49, 0], [0x4b, 0], [0x82, 0]];
      this.outbox.push([endpoint, concat(bytes(4), u16le(list.length), ...list.map(([e, enc]) => concat(u16le(e), bytes(enc))))]);
    } else if (endpoint === Endpoint.AUTH) {
      if (p[0] === 0) reply(0x10, 0, 1, 1, 1, 0, 1);
      if (p[0] === 4) {
        this.pending = new ChannelCipher(sharedSecret(this.keys.privateKey, p.slice(4, 52)), this.key);
        this.outbox.push([endpoint, concat(bytes(0x10, 4, 1), this.challenge, this.keys.publicKey)]);
      }
      if (p[0] === 5) {
        const c = this.pending!;
        const ok = equal(p.slice(1, 17), aesEncrypt(this.key, this.challenge)) && equal(p.slice(17, 33), aesEncrypt(c.sessionKey, this.challenge));
        reply(0x10, 5, ok ? 1 : 0x26);
        if (ok) { [c.txCounter, c.rxCounter] = [c.rxCounter, c.txCounter]; this.cipher = c; }
      }
    } else if (endpoint === Endpoint.BATTERY) reply(4, 1, 77, 0);
    else if (endpoint === Endpoint.OPEN_APP) reply(5, this.refuseLive ? 3 : 0);
    else if (endpoint === Endpoint.HEART_RATE) { reply(4, 1); if (p[1] === 1) reply(5, 62, 0); }
    else if (endpoint === Endpoint.READINESS && p[0] === 8) {
      const list = this.readiness.filter((r) => readU32(r, 0) >= readU32(p, 1));
      this.outbox.push([endpoint, concat(bytes(9, list.length ? 0 : 2, list.length), ...list)]);
    } else if (endpoint === Endpoint.HISTORY) this.respondHistory(p, reply);
  }

  private respondHistory(p: Uint8Array, reply: (...b: number[]) => void) {
    if (p[0] === 1) {
      if (this.stubborn > 0) { this.stubborn--; return reply(0x10, 1, 5); }
      if (this.open) return reply(0x10, 1, 5); // Der vorige Abruf wurde nicht bestätigt.
      const tz = (p[9] << 24) >> 24;
      const since = Date.UTC(readU16(p, 2), p[4] - 1, p[5], p[6], p[7], p[8]) / 1000 - tz * 900;
      if (p[1] === 5 || p[1] === 6) {
        const w = this.workouts.find((x) => x.start >= since), block = w ? (p[1] === 5 ? w.summary : w.detail) : bytes();
        this.open = { block };
        this.outbox.push([Endpoint.HISTORY, concat(bytes(0x10, 1, 1), u32le(block.length), w ? encodeTime(w.start) : p.slice(2, 10), bytes(0))]);
        return;
      }
      if (p[1] === 59) {
        const e = this.effects.find((x) => x.end >= since), block = e ? bytes(...(e.own ? [0x3d, ...new Uint8Array(new Float32Array([e.own]).buffer)] : []), ...(e.last ? int(21, e.last) : []), ...int(26, e.end)) : bytes();
        this.open = { block };
        this.outbox.push([Endpoint.HISTORY, concat(bytes(0x10, 1, 1), u32le(block.length), e ? encodeTime(e.end) : p.slice(2, 10), bytes(0))]);
        return;
      }
      // Zwei Datensätze je Block, damit auch das Weiterblättern geprüft wird.
      const block = concat(...(this.records[p[1]] ?? []).filter((r) => readU32(r, 0) >= since).slice(0, 2));
      const s = this.series[p[1]], first = s && Math.max(0, Math.ceil((since - s.from) / 60)), rows = s?.rows.slice(first, first + 700);
      this.open = { block: rows ? concat(...rows) : block };
      this.outbox.push([Endpoint.HISTORY, concat(bytes(0x10, 1, 1), u32le(rows ? rows.length : block.length), s ? encodeTime(s.from + first * 60) : p.slice(2, 10), bytes(0))]);
    } else if (p[0] === 2 && this.open) {
      const { block } = this.open;
      for (let i = 0; i * 19 < block.length; i++) {
        if (i === this.dropPacket) { this.dropPacket = -1; continue; }
        this.history.emit(concat(bytes(i & 0xff), block.subarray(i * 19, (i + 1) * 19)));
      }
      this.outbox.push([Endpoint.HISTORY, concat(bytes(0x10, 2, 1), u32le(crc32(block)))]);
    } else if (p[0] === 3) {
      this.open = null;
      reply(0x10, 3, 1);
    }
  }
}
