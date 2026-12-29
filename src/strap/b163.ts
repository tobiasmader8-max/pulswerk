import { concat } from "./bytes";

/**
 * ECDH auf NIST B-163 (sect163r2), der Kurve, mit der sich der Strap anmeldet. WebCrypto kennt sie nicht.
 * Körper GF(2^163) mit f(x) = x^163 + x^7 + x^6 + x^3 + 1, Kurve y² + xy = x³ + x² + b.
 * Auf der Leitung: Zahlen als 24 Byte Little Endian, öffentlicher Schlüssel = X und Y, Geheimnis = X.
 */
const M = 163;
const F = (1n << 163n) | 0xc9n;
export const B = 0x20a601907b8c953ca1481eb10512f78744a3205fdn;
export const N = 0x40000000000000000000292fe77e70c12a4234c33n;
export const PUBLIC_KEY_BYTES = 48;

export type Point = { x: bigint; y: bigint } | null; // null ist der unendlich ferne Punkt
export const G: Point = { x: 0x3f0eba16286a2d57ea0991168d4994637e8343e36n, y: 0x0d51fbc6c71a0094fa2cdd545b11c5c0c797324f1n };

const bitLength = (v: bigint) => (v === 0n ? 0 : v.toString(2).length);

export function mul(a: bigint, b: bigint): bigint {
  let out = 0n;
  for (let x = a, y = b; y > 0n; y >>= 1n) {
    if (y & 1n) out ^= x;
    x <<= 1n;
    if ((x >> 163n) & 1n) x ^= F;
  }
  return out;
}

export function inv(a: bigint): bigint {
  if (a === 0n) throw new Error("Null hat kein Inverses");
  let u = a, v = F, g1 = 1n, g2 = 0n;
  while (u !== 1n) {
    let j = bitLength(u) - bitLength(v);
    if (j < 0) {
      [u, v] = [v, u];
      [g1, g2] = [g2, g1];
      j = -j;
    }
    u ^= v << BigInt(j);
    g1 ^= g2 << BigInt(j);
  }
  while (bitLength(g1) > M) g1 ^= F << BigInt(bitLength(g1) - 1 - M);
  return g1;
}

export function isOnCurve(p: Point): boolean {
  if (!p) return true;
  if (bitLength(p.x) > M || bitLength(p.y) > M) return false;
  const x2 = mul(p.x, p.x);
  return (mul(p.y, p.y) ^ mul(p.x, p.y)) === (mul(x2, p.x) ^ x2 ^ B);
}

function double(p: Point): Point {
  if (!p || p.x === 0n) return null;
  const l = p.x ^ mul(p.y, inv(p.x));
  const x = mul(l, l) ^ l ^ 1n;
  return { x, y: mul(p.x, p.x) ^ mul(l ^ 1n, x) };
}

function add(p: Point, q: Point): Point {
  if (!p) return q;
  if (!q) return p;
  if (p.x === q.x) return p.y === q.y ? double(p) : null;
  const l = mul(p.y ^ q.y, inv(p.x ^ q.x));
  const x = mul(l, l) ^ l ^ p.x ^ q.x ^ 1n;
  return { x, y: mul(l, p.x ^ x) ^ x ^ p.y };
}

export function multiply(k: bigint, p: Point): Point {
  let out: Point = null;
  for (let i = bitLength(k) - 1; i >= 0; i--) {
    out = double(out);
    if ((k >> BigInt(i)) & 1n) out = add(out, p);
  }
  return out;
}

const toLe = (v: bigint) => Uint8Array.from({ length: 24 }, (_, i) => Number((v >> BigInt(8 * i)) & 0xffn));
const fromLe = (b: Uint8Array) => b.reduceRight((n, v) => (n << 8n) | BigInt(v), 0n);

export function encodePoint(p: Point): Uint8Array {
  if (!p) throw new Error("Unendlich ferner Punkt");
  return concat(toLe(p.x), toLe(p.y));
}

export function decodePoint(b: Uint8Array): Point {
  if (b.length !== PUBLIC_KEY_BYTES) throw new Error("Öffentlicher Schlüssel hat die falsche Länge");
  const p = { x: fromLe(b.subarray(0, 24)), y: fromLe(b.subarray(24)) };
  // Der Kofaktor ist 2: Ein Punkt der Ordnung 2 läge auf der Kurve und ergäbe das Geheimnis 0.
  if (!isOnCurve(p) || multiply(N, p) !== null) throw new Error("Öffentlicher Schlüssel des Straps ist ungültig");
  return p;
}

export type KeyPair = { privateKey: bigint; publicKey: Uint8Array };

export function generateKeyPair(): KeyPair {
  for (;;) {
    const k = fromLe(crypto.getRandomValues(new Uint8Array(24))) & ((1n << 163n) - 1n);
    if (k > 0n && k < N) return { privateKey: k, publicKey: encodePoint(multiply(k, G)) };
  }
}

export function sharedSecret(privateKey: bigint, peerPublic: Uint8Array): Uint8Array {
  const s = multiply(privateKey, decodePoint(peerPublic));
  if (!s) throw new Error("Gemeinsames Geheimnis ist ungültig");
  return toLe(s.x);
}
