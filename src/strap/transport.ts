import { bytes, concat, readU16, readU32, u16le, u32le } from "./bytes";
import { encryptedSize } from "./crypto";

/** Zerlegt Nachrichten in Funkpakete und setzt sie wieder zusammen (Rahmenformat v2). */
export const Flag = { FIRST: 1, LAST: 2, NEEDS_ACK: 4, ENCRYPTED: 8 } as const;
export const Ack = { SUCCESS: 1, SESSION_MISMATCH: 2, PACKET_LOST: 3, BAD_FORMAT: 4, UNKNOWN_ENDPOINT: 5 } as const;
const DATA = 3, ACK = 4, FIRST_HEADER = 11, NEXT_HEADER = 5, ACK_EVERY = 16;

/** Passt in jedes Paket, auch wenn iPhone und Strap keine größeren aushandeln. Gesendet wird nur wenig. */
export const PAYLOAD_MTU = 20;

export function buildChunks(m: { endpoint: number; sessionId: number; data: Uint8Array; plainLength?: number; encrypted?: boolean; wantAck?: boolean }): Uint8Array[] {
  const { endpoint, sessionId, data, plainLength = data.length, encrypted = false, wantAck = true } = m;
  const chunks: Uint8Array[] = [];
  let offset = 0;
  do {
    const index = chunks.length, first = index === 0;
    const part = data.subarray(offset, offset + PAYLOAD_MTU - (first ? FIRST_HEADER : NEXT_HEADER));
    offset += part.length;
    const last = offset >= data.length;
    const flags = (first ? Flag.FIRST : 0) | (last ? Flag.LAST : 0) | (encrypted ? Flag.ENCRYPTED : 0)
      | ((last && wantAck) || (index + 1) % ACK_EVERY === 0 ? Flag.NEEDS_ACK : 0);
    const head = bytes(DATA, flags, 0, sessionId, index & 0xff);
    chunks.push(first ? concat(head, u32le(plainLength), u16le(endpoint), part) : concat(head, part));
  } while (offset < data.length);
  return chunks;
}

export type DeviceAck = { sessionId: number; status: number };

export function parseDeviceAck(p: Uint8Array): DeviceAck | null {
  if (p.length < 4 || p[0] !== ACK) return null;
  if (p.length === 4) return { sessionId: p[1], status: p[2] };
  return p[1] === 0 ? { sessionId: p[2], status: p[3] } : null;
}

export type Message = { endpoint: number; payload: Uint8Array };

export class Reassembler {
  private sessionId = -1;
  private endpoint = 0;
  private total = 0;
  private encrypted = false;
  private lastIndex = 0;
  private parts: Uint8Array[] = [];

  constructor(private readonly on: {
    known: (endpoint: number) => boolean;
    decrypt: (sessionId: number, data: Uint8Array, length: number) => Uint8Array;
    message: (m: Message) => void;
    undecryptable?: (e: unknown) => void;
  }) {}

  private reset() { this.sessionId = -1; this.parts = []; }

  /** Nimmt ein Paket an und liefert die Bestätigung, die an den Strap zurückgeht, falls er eine will. */
  accept(p: Uint8Array): Uint8Array | null {
    if (p.length < NEXT_HEADER || p[0] !== DATA || p[2] !== 0) return null;
    const flags = p[1], session = p[3], index = p[4];
    const ack = (status: number) => (flags & Flag.NEEDS_ACK || status !== Ack.SUCCESS ? bytes(ACK, 0, session, status, index) : null);
    const fail = (status: number) => { this.reset(); return ack(status); };

    if (flags & Flag.FIRST) {
      if (p.length < FIRST_HEADER) return ack(Ack.BAD_FORMAT);
      this.sessionId = session;
      this.total = readU32(p, 5);
      this.endpoint = readU16(p, 9);
      this.encrypted = (flags & Flag.ENCRYPTED) !== 0;
      this.parts = [p.slice(FIRST_HEADER)];
      if (!this.on.known(this.endpoint)) return fail(Ack.UNKNOWN_ENDPOINT);
    } else {
      // Fortsetzung ohne Anfang: Das erste Paket ging verloren, hier gibt es nichts zu bestätigen.
      if (this.sessionId === -1) return null;
      if (session !== this.sessionId) return fail(Ack.SESSION_MISMATCH);
      if (index !== ((this.lastIndex + 1) & 0xff)) return fail(Ack.PACKET_LOST);
      if (flags & Flag.ENCRYPTED) this.encrypted = true;
      this.parts.push(p.slice(NEXT_HEADER));
    }
    this.lastIndex = index;

    const size = this.parts.reduce((n, x) => n + x.length, 0);
    const expected = this.encrypted ? encryptedSize(this.total) : this.total;
    if (size > expected) return fail(Ack.BAD_FORMAT);
    if (!(flags & Flag.LAST)) return ack(Ack.SUCCESS);
    if (size !== expected) return fail(Ack.BAD_FORMAT);

    const raw = concat(...this.parts), { endpoint, encrypted, total } = this;
    this.reset();
    try {
      this.on.message({ endpoint, payload: encrypted ? this.on.decrypt(session, raw, total) : raw });
    } catch (e) {
      // Wie in der Zepp-App: als empfangen bestätigen, sonst schickt der Strap dasselbe endlos erneut.
      this.on.undecryptable?.(e);
    }
    return ack(Ack.SUCCESS);
  }
}
