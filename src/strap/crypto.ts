import { ecb } from "@noble/ciphers/aes.js";
import { concat, readU32, u32le } from "./bytes";

/** AES-128-ECB ohne Auffüllung. Der Strap verlangt es so, WebCrypto bietet es nicht an. */
export const aesEncrypt = (key: Uint8Array, data: Uint8Array) => ecb(key, { disablePadding: true }).encrypt(data);
const aesDecrypt = (key: Uint8Array, data: Uint8Array) => ecb(key, { disablePadding: true }).decrypt(data);

export function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of data) {
    c ^= b;
    for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  }
  return ~c >>> 0;
}

export const encryptedSize = (plainLength: number) => Math.ceil((plainLength + 8) / 16) * 16;

const MOD = 0xffffffff, REPLAY_WINDOW = 100_000;

/** Verschlüsselung einer Verbindung, abgeleitet aus dem ECDH-Geheimnis (24 Byte) und dem Schlüssel des Straps. */
export class ChannelCipher {
  readonly sessionKey: Uint8Array;
  txCounter: number;
  rxCounter: number;

  constructor(shared: Uint8Array, authKey: Uint8Array) {
    this.sessionKey = authKey.map((k, i) => k ^ shared[8 + i]);
    this.txCounter = readU32(shared, 0);
    this.rxCounter = readU32(shared, 4);
  }

  private messageKey(sessionId: number) { return this.sessionKey.map((k) => k ^ sessionId); }

  encrypt(sessionId: number, payload: Uint8Array): Uint8Array {
    const body = concat(payload, u32le(this.txCounter));
    const padded = new Uint8Array(encryptedSize(payload.length));
    padded.set(concat(body, u32le(crc32(body))));
    this.txCounter = (this.txCounter + 1) % MOD;
    return aesEncrypt(this.messageKey(sessionId), padded);
  }

  decrypt(sessionId: number, data: Uint8Array, length: number): Uint8Array {
    if (data.length !== encryptedSize(length)) throw new Error("Falsche Länge");
    const plain = aesDecrypt(this.messageKey(sessionId), data);
    if (crc32(plain.subarray(0, length + 4)) !== readU32(plain, length + 4)) throw new Error("Prüfsumme falsch");
    const counter = readU32(plain, length);
    if ((counter - this.rxCounter + MOD) % MOD > REPLAY_WINDOW) throw new Error("Zähler außerhalb des Fensters");
    this.rxCounter = counter;
    return plain.slice(0, length);
  }
}
