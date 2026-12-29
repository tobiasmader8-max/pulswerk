/** Kleine Helfer für das Funkformat des Straps. Alle Zahlen darin sind Little Endian. */

export const bytes = (...values: number[]) => Uint8Array.from(values);

export function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

export const u16le = (v: number) => bytes(v & 0xff, (v >>> 8) & 0xff);
export const u32le = (v: number) => bytes(v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff);
export const readU16 = (b: Uint8Array, at: number) => b[at] | (b[at + 1] << 8);
export const readU32 = (b: Uint8Array, at: number) => (readU16(b, at) | (readU16(b, at + 2) << 16)) >>> 0;

export const equal = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);
export const toHex = (b: Uint8Array) => Array.from(b, (v) => v.toString(16).padStart(2, "0")).join("");
export const hex4 = (n: number) => n.toString(16).padStart(4, "0");

export function fromHex(text: string): Uint8Array {
  const clean = text.replace(/[\s:]/g, "").replace(/^0x/i, "");
  if (clean.length % 2 || /[^0-9a-f]/i.test(clean)) throw new Error("Kein gültiger Hex-Text");
  return Uint8Array.from({ length: clean.length / 2 }, (_, i) => parseInt(clean.slice(i * 2, i * 2 + 2), 16));
}

/** Liest nacheinander. Über das Ende hinaus wirft DataView einen RangeError. */
export class Reader {
  private readonly view: DataView;
  constructor(private readonly data: Uint8Array, public pos = 0) {
    this.view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  }
  get remaining() { return this.data.length - this.pos; }
  u8() { return this.view.getUint8(this.pos++); }
  s8() { return this.view.getInt8(this.pos++); }
  u16() { this.pos += 2; return this.view.getUint16(this.pos - 2, true); }
  s16() { this.pos += 2; return this.view.getInt16(this.pos - 2, true); }
  u32() { this.pos += 4; return this.view.getUint32(this.pos - 4, true); }
  rest() { const r = this.data.slice(this.pos); this.pos = this.data.length; return r; }
}
