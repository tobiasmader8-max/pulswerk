import { generateKeyPair, PUBLIC_KEY_BYTES, sharedSecret } from "./b163";
import { bytes, concat, hex4, Reader, toHex } from "./bytes";
import { aesEncrypt, ChannelCipher } from "./crypto";
import { Emitter, TimeoutError } from "./emitter";
import { Ack, buildChunks, parseDeviceAck, Reassembler, type Message } from "./transport";

export const Endpoint = {
  SERVICES: 0x0000, CONNECT: 0x0015, OPEN_APP: 0x001d, BATTERY: 0x0029, HEART_RATE: 0x0048, READINESS: 0x0049, HISTORY: 0x004b, AUTH: 0x0082,
  /** Trainings. Hier wird nur zugehört, gesendet wird nichts. */ WORKOUT: 0x0019,
} as const;

/** Die Funkseite. In der App ist das Web Bluetooth, in den Tests ein nachgebauter Strap. */
export interface StrapLink {
  /** Schreibt auf 0016, Nachrichten an den Strap. */
  writeControl(data: Uint8Array): Promise<void>;
  /** Schreibt auf 0017, Bestätigungen für Pakete vom Strap. */
  writeData(data: Uint8Array): Promise<void>;
  /** Meldungen von 0016 und 0017. */
  control: Emitter<Uint8Array>;
  data: Emitter<Uint8Array>;
}

export class AuthError extends Error {
  constructor(public readonly status: number) { super(`Anmeldung abgelehnt (Status 0x${status.toString(16)})`); }
}
export class ProtocolError extends Error {}

export type Log = (line: string) => void;

export class Session {
  private readonly messages = new Emitter<Message>();
  private services = new Map<number, boolean>();
  private cipher: ChannelCipher | null = null;
  private nextId = 0;
  private sending: Promise<unknown> = Promise.resolve();
  private awaitAcks = true;

  constructor(private readonly link: StrapLink, private readonly log: Log = () => {}) {
    const reassembler = new Reassembler({
      known: (e) => e === Endpoint.SERVICES || e === Endpoint.AUTH || this.services.has(e),
      decrypt: (id, data, length) => {
        if (!this.cipher) throw new Error("Verschlüsselt vor der Anmeldung");
        return this.cipher.decrypt(id, data, length);
      },
      message: (m) => this.messages.emit(m),
      undecryptable: () => log("Nachricht nicht entschlüsselbar, verworfen"),
    });
    link.data.on((p) => {
      const ack = reassembler.accept(p);
      if (ack) link.writeData(ack).catch(() => log("Bestätigung nicht gesendet"));
    });
    // Was der Strap von selbst zu Trainings meldet, zeigt vielleicht, wie er sie startet.
    this.on(Endpoint.WORKOUT, (p) => this.log(`Training 0019: ${toHex(p.slice(0, 48))}${p.length > 48 ? ` und ${p.length - 48} Byte mehr` : ""}`));
    // Der Strap fragt ab und zu, ob noch jemand da ist. Ohne Antwort trennt er.
    this.on(Endpoint.CONNECT, (p) => {
      if (p[0] === 0x03) this.send(Endpoint.CONNECT, bytes(0x04), false).catch(() => log("Lebenszeichen nicht gesendet"));
    });
  }

  has(endpoint: number) { return this.services.has(endpoint); }

  on(endpoint: number, fn: (payload: Uint8Array) => void) {
    return this.messages.on((m) => { if (m.endpoint === endpoint && m.payload.length) fn(m.payload); });
  }

  close(e: Error) { this.messages.close(e); this.cipher = null; }

  /** Version, Liste der Dienste, Anmeldung. Wirft AuthError, wenn der Schlüssel nicht passt. */
  async handshake(authKey: Uint8Array) {
    const version = this.link.control.next((p) => (p[0] === 0x02 && p.length >= 2 ? p : null), 8_000, "Version");
    await this.link.writeControl(bytes(0x01));
    const v = await version.promise;
    this.log(`Kanalversion ${v[1]}, Verschlüsselung ${v.length >= 3 ? v[2] : "fehlt"}`);
    if (v[1] !== 2 || v.length < 3 || !v[2]) throw new ProtocolError("Dieses Gerät spricht ein anderes Protokoll");

    const r = new Reader(await this.request(Endpoint.SERVICES, bytes(0x03), (p) => p[0] === 0x04, 8_000, false), 1);
    for (let n = r.u16(); n > 0; n--) this.services.set(r.u16(), r.u8() !== 0);
    this.log(`Dienste: ${[...this.services].map(([e, enc]) => hex4(e) + (enc ? "*" : "")).join(" ")}`);
    if (!this.has(Endpoint.AUTH)) throw new ProtocolError("Der Strap bietet keine Anmeldung an");

    // Die Zepp-App fragt das zuerst ab und macht auch ohne Antwort weiter.
    await this.auth(0x00, bytes(0x00), 5_000).catch((e) => {
      if (!(e instanceof TimeoutError)) throw e;
      this.log("Keine Anmeldeauskunft, weiter ohne");
    });

    const keys = generateKeyPair();
    const step1 = await this.auth(0x04, concat(bytes(0x04, 0x02, 0x00, 0x02), keys.publicKey));
    if (step1[0] !== 1) throw new AuthError(step1[0]);
    if (step1.length < 17 + PUBLIC_KEY_BYTES) throw new ProtocolError("Antwort beim Schlüsseltausch zu kurz");
    this.log("Schlüsseltausch beantwortet");
    const challenge = step1.slice(1, 17);
    const cipher = new ChannelCipher(sharedSecret(keys.privateKey, step1.slice(17, 17 + PUBLIC_KEY_BYTES)), authKey);
    const step2 = await this.auth(0x05, concat(bytes(0x05), aesEncrypt(authKey, challenge), aesEncrypt(cipher.sessionKey, challenge)));
    if (step2[0] !== 1) throw new AuthError(step2[0]);
    this.cipher = cipher;
    this.log("Angemeldet");
  }

  /** Antworten beginnen mit `10 <Befehl>`, danach kommt der Status. */
  private async auth(command: number, payload: Uint8Array, timeoutMs = 15_000) {
    const reply = await this.request(Endpoint.AUTH, payload, (p) => p.length >= 3 && p[0] === 0x10 && p[1] === command, timeoutMs);
    return reply.slice(2);
  }

  /** Immer nur eine Nachricht gleichzeitig, sonst vermischen sich ihre Pakete. */
  send(endpoint: number, payload: Uint8Array, wantAck = true): Promise<void> {
    const run = this.sending.then(async () => {
      if ((await this.sendOnce(endpoint, payload, wantAck)) === Ack.PACKET_LOST) {
        this.log(`Nachricht an ${hex4(endpoint)} ging verloren, sende erneut`);
        await this.sendOnce(endpoint, payload, wantAck);
      }
    });
    this.sending = run.catch(() => {});
    return run;
  }

  private async sendOnce(endpoint: number, payload: Uint8Array, wantAck: boolean): Promise<number | null> {
    const sessionId = this.nextId;
    this.nextId = (this.nextId + 1) & 0xff;
    const cipher = this.services.get(endpoint) ? this.cipher : null;
    const chunks = buildChunks({
      endpoint, sessionId, data: cipher ? cipher.encrypt(sessionId, payload) : payload,
      plainLength: payload.length, encrypted: !!cipher, wantAck: wantAck || !!cipher,
    });
    const ack = cipher && this.awaitAcks
      ? this.link.control.next((p) => { const a = parseDeviceAck(p); return a?.sessionId === sessionId ? a.status : null; }, 3_000, "Bestätigung")
      : null;
    try {
      for (const c of chunks) await this.link.writeControl(c);
      return ack ? await ack.promise : null;
    } catch (e) {
      if (!(e instanceof TimeoutError)) throw e;
      this.awaitAcks = false;
      this.log("Strap bestätigt verschlüsselte Nachrichten nicht, warte nicht mehr darauf");
      return null;
    } finally {
      ack?.cancel();
    }
  }

  /** Sendet und wartet auf die erste passende Antwort desselben Dienstes. */
  async request(endpoint: number, payload: Uint8Array, matches: (p: Uint8Array) => boolean = () => true, timeoutMs = 10_000, wantAck = true) {
    const reply = this.messages.next(
      (m) => (m.endpoint === endpoint && m.payload.length && matches(m.payload) ? m.payload : null), timeoutMs, `Dienst ${hex4(endpoint)}`);
    try {
      await this.send(endpoint, payload, wantAck);
      return await reply.promise;
    } finally {
      reply.cancel();
    }
  }
}
