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

/** Eine Minute: Zustand, Schritte, Puls. */
export const minuteRecord = (hr: number, steps = 0, mode = 0x70) => bytes(mode, 10, steps, hr, 5, 0, 0, 0);
export const temperatureRecord = (celsius: number) => concat(u16le(2500), u16le(Math.round(celsius * 100)), bytes(0, 0, 0, 0));
export const hrvRecord = (time: number, rmssd: number) => concat(u32le(time), bytes(4, rmssd));

/** Die Geräteseite des Protokolls: Version, Dienste, Anmeldung, Akku, Puls und Verlauf. */
export class SimStrap implements StrapLink {
  readonly control = new Emitter<Uint8Array>();
  readonly data = new Emitter<Uint8Array>();
  readonly history = new Emitter<Uint8Array>();
  records: Record<number, Uint8Array[]> = {};
  /** Minutenreihen: 8 Byte je Minute ab `from`. */
  series: Record<number, { from: number; rows: Uint8Array[] }> = {};
  phoneAcks = 0;
  received: { endpoint: number; payload: Uint8Array; flags: number }[] = [];
  /** Störungen zum Ausprobieren */
  loseNextEncrypted = false;
  dropPacket = -1;
  refuseLive = false;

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
      const [endpoint, payload] = m, sessionId = this.session++ & 0xff, enc = endpoint === Endpoint.BATTERY ? this.cipher : null;
      for (const c of buildChunks({ endpoint, sessionId, data: enc ? enc.encrypt(sessionId, payload) : payload, plainLength: payload.length, encrypted: !!enc }))
        this.data.emit(c);
    }
  }

  private respond(endpoint: number, p: Uint8Array) {
    const reply = (...b: number[]) => this.outbox.push([endpoint, bytes(...b)]);
    if (endpoint === Endpoint.SERVICES) {
      const list: [number, number][] = [[0, 0], [0x15, 0], [0x1d, 0], [0x29, 1], [0x48, 0], [0x4b, 0], [0x82, 0]];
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
    else if (endpoint === Endpoint.HISTORY) this.respondHistory(p, reply);
  }

  private respondHistory(p: Uint8Array, reply: (...b: number[]) => void) {
    if (p[0] === 1) {
      if (this.open) return reply(0x10, 1, 5); // Der vorige Abruf wurde nicht bestätigt.
      const tz = (p[9] << 24) >> 24;
      const since = Date.UTC(readU16(p, 2), p[4] - 1, p[5], p[6], p[7], p[8]) / 1000 - tz * 900;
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
