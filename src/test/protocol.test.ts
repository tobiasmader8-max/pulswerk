import { createCipheriv, createECDH, getCurves, randomBytes } from "node:crypto";
import { crc32 as zlibCrc } from "node:zlib";
import { describe, expect, it } from "vitest";
import { B, decodePoint, encodePoint, G, generateKeyPair, inv, isOnCurve, mul, multiply, N, sharedSecret } from "../strap/b163";
import { bytes, fromHex, toHex } from "../strap/bytes";
import { aesEncrypt, ChannelCipher, crc32, encryptedSize } from "../strap/crypto";
import { buildChunks, parseDeviceAck, Reassembler, type Message } from "../strap/transport";

describe("Kurve B-163", () => {
  it("hat einen Erzeuger der Ordnung N", () => {
    expect(isOnCurve(G)).toBe(true);
    expect(multiply(N, G)).toBeNull();
    const a = 0x123456789abcdef0123456789abcdef01234567n;
    expect(mul(a, inv(a))).toBe(1n);
  });
  it.runIf(getCurves().includes("sect163r2"))("rechnet wie OpenSSL", () => {
    for (let i = 0; i < 3; i++) {
      const other = createECDH("sect163r2");
      const pub = other.generateKeys(); // 04 | X (21) | Y (21), Big Endian
      const le = (b: Buffer) => [...b].reverse().concat([0, 0, 0]);
      const mine = generateKeyPair();
      const be = (b: Uint8Array) => Buffer.from([...b.slice(0, 21)].reverse());
      const theirs = other.computeSecret(Buffer.concat([Buffer.from([4]), be(mine.publicKey.slice(0, 24)), be(mine.publicKey.slice(24))]));
      const ours = sharedSecret(mine.privateKey, Uint8Array.from([...le(pub.subarray(1, 22)), ...le(pub.subarray(22))]));
      expect(toHex(ours)).toBe(Buffer.from(le(theirs)).toString("hex"));
    }
  });
  it("schreibt Little Endian", () => {
    const g = encodePoint(G);
    expect([g.length, g[0], g[23]]).toEqual([48, 0x36, 0]);
  });
  it("lehnt Punkte der Ordnung 2 und Punkte neben der Kurve ab", () => {
    const y = 0x2c25b85badf8927593d21c366da89c03969f34da5n;
    expect(mul(y, y)).toBe(B);
    expect(() => decodePoint(encodePoint({ x: 0n, y }))).toThrow();
    expect(() => decodePoint(encodePoint({ x: 5n, y: 7n }))).toThrow();
  });
});

describe("Verschlüsselung", () => {
  it("stimmt mit OpenSSL und zlib überein", () => {
    const key = randomBytes(16), data = randomBytes(48);
    const c = createCipheriv("aes-128-ecb", key, null).setAutoPadding(false);
    expect(toHex(aesEncrypt(key, data))).toBe(Buffer.concat([c.update(data), c.final()]).toString("hex"));
    expect(crc32(data)).toBe(zlibCrc(data));
  });
  it("geht durch Pakete und zurück", () => {
    const shared = Uint8Array.from({ length: 24 }, (_, i) => i + 1), key = Uint8Array.from({ length: 16 }, (_, i) => 0xa0 + i);
    const phone = new ChannelCipher(shared, key), strap = new ChannelCipher(shared, key);
    strap.rxCounter = phone.txCounter;
    const text = new TextEncoder().encode("eine etwas längere verschlüsselte Nachricht an den Strap");
    const data = phone.encrypt(3, text), got: Message[] = [];
    expect(data.length).toBe(encryptedSize(text.length));
    const r = new Reassembler({ known: () => true, decrypt: (...a) => strap.decrypt(...a), message: (m) => got.push(m) });
    for (const c of buildChunks({ endpoint: 0x47, sessionId: 3, data, plainLength: text.length, encrypted: true })) r.accept(c);
    expect(got).toEqual([{ endpoint: 0x47, payload: text }]);
  });
});

describe("Pakete", () => {
  const reassembler = (got: Message[], known = () => true) =>
    new Reassembler({ known, decrypt: () => { throw new Error(); }, message: (m) => got.push(m) });

  it("entsprechen den Beispielen der Protokollbeschreibung", () => {
    expect(buildChunks({ endpoint: 0, sessionId: 0, data: bytes(3) }).map(toHex)).toEqual(["030700000001000000000003"]);
    const c = buildChunks({ endpoint: 0x82, sessionId: 7, data: new Uint8Array(52) });
    expect(c.map((x) => x.length)).toEqual([20, 20, 20, 18]);
    expect(c.map((x) => x[1])).toEqual([1, 0, 0, 6]);
    expect([c[0][5], c[0][9]]).toEqual([0x34, 0x82]);
  });
  it("werden zusammengesetzt und nur am Ende bestätigt", () => {
    const got: Message[] = [], data = Uint8Array.from({ length: 40 }, (_, i) => i * 3), r = reassembler(got);
    const acks = buildChunks({ endpoint: 0x29, sessionId: 5, data }).map((c) => r.accept(c));
    expect(got).toEqual([{ endpoint: 0x29, payload: data }]);
    expect(acks.map((a) => a && toHex(a))).toEqual([null, null, null, "0400050103"]);
  });
  it("melden Lücken, danach geht die nächste Nachricht durch", () => {
    const got: Message[] = [], r = reassembler(got), c = buildChunks({ endpoint: 1, sessionId: 9, data: new Uint8Array(40) });
    r.accept(c[0]);
    expect(r.accept(c[2])![3]).toBe(3);
    expect(r.accept(c[3])).toBeNull();
    buildChunks({ endpoint: 1, sessionId: 10, data: new Uint8Array(5) }).forEach((x) => r.accept(x));
    expect(got).toHaveLength(1);
  });
  it("bestätigen Unlesbares und lehnen fremde Dienste ab", () => {
    const got: Message[] = [];
    const chunk = buildChunks({ endpoint: 1, sessionId: 3, data: new Uint8Array(16), plainLength: 4, encrypted: true });
    expect(chunk.map((c) => reassembler(got).accept(c)).at(0)).toBeNull();
    const r = reassembler(got);
    expect(chunk.map((c) => r.accept(c)).at(-1)![3]).toBe(1);
    expect(reassembler(got, () => false).accept(buildChunks({ endpoint: 2, sessionId: 1, data: bytes(1) })[0])![3]).toBe(5);
    expect(got).toHaveLength(0);
  });
  it("kennt beide Formen der Bestätigung", () => {
    expect(parseDeviceAck(fromHex("0400010103"))).toEqual({ sessionId: 1, status: 1 });
    expect(parseDeviceAck(fromHex("04050102"))).toEqual({ sessionId: 5, status: 1 });
    expect(parseDeviceAck(fromHex("0405010200"))).toBeNull();
    expect(parseDeviceAck(fromHex("03"))).toBeNull();
  });
});
