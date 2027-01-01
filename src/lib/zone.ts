/**
 * Welche Zeitzone wann galt. Tage, Nächte und Tagebuch gehören zu der Uhr, nach der die Person damals lebte,
 * nicht zu der, die das Telefon heute zeigt. Ohne Reise gilt überall die Zone des Geräts und nichts wird umgerechnet.
 */
export type Move = { /** Ab hier gilt die Zone, in Sekunden. */ from: number; zone: string };
let moves: Move[] = [], device = Intl.DateTimeFormat().resolvedOptions().timeZone;
const two = (n: number) => String(n).padStart(2, "0");

const formats = new Map<string, Intl.DateTimeFormat>(), offsets = new Map<string, Map<number, number>>();
/** Abstand zu UTC in Sekunden. Zeitumstellungen liegen immer auf einer vollen Viertelstunde, so lange gilt ein gemerkter Wert. */
function offset(zone: string, t: number): number {
  let known = offsets.get(zone), f = formats.get(zone);
  if (!known) offsets.set(zone, (known = new Map()));
  const slot = Math.floor(t / 900), old = known.get(slot);
  if (old !== undefined) return old;
  if (!f) formats.set(zone, (f = new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" })));
  const p = Object.fromEntries(f.formatToParts(slot * 900_000).map((x) => [x.type, Number(x.value)])), v = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) / 1000 - slot * 900;
  known.set(slot, v);
  return v;
}
const simple = () => !moves.length || (moves.length === 1 && moves[0].zone === device);
const zoneAt = (t: number) => (moves.findLast((m) => m.from <= t) ?? moves[0]).zone;
/** Wanduhr in einer Zone: Die üblichen Abfragen wie `getHours()` liefern, was dort auf der Uhr stand. */
function wall(t: number, zone: string): Date {
  if (zone === device) return new Date(t * 1000);
  const d = new Date((t + offset(zone, t)) * 1000);
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds());
}
export const local = (t: number) => (simple() ? new Date(t * 1000) : wall(t, zoneAt(t)));
const keyOf = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
export const dayKey = (t: number) => keyOf(local(t));

function inZone(key: string, minute: number, zone: string): number {
  const [y, m, d] = key.split("-").map(Number);
  if (zone === device) return new Date(y, m - 1, d, 0, minute).getTime() / 1000;
  const plain = Date.UTC(y, m - 1, d, 0, minute) / 1000, first = plain - offset(zone, plain);
  return plain - offset(zone, first);
}
/** Der Zeitpunkt, an dem die Uhr an diesem Tag so viele Minuten nach Mitternacht zeigte. Auf einem Flug übersprungene Zeiten fallen auf den Wechsel. */
export function momentOf(key: string, minute = 0): number {
  if (simple()) return inZone(key, minute, device);
  for (let i = 0; i < moves.length - 1; i++) { const t = inZone(key, minute, moves[i].zone); if (t < moves[i + 1].from) return Math.max(t, i ? moves[i].from : t); }
  const last = moves.at(-1)!, t = inZone(key, minute, last.zone);
  return moves.length > 1 ? Math.max(t, last.from) : t;
}

/** Prüft eine gespeicherte Liste. */
export function validMoves(x: unknown): x is Move[] {
  return Array.isArray(x) && x.length <= 200 && x.every((m: Move, i) => {
    if (!m || typeof m.from !== "number" || !Number.isFinite(m.from) || typeof m.zone !== "string" || (i && m.from <= x[i - 1].from)) return false;
    try { offset(m.zone, 0); return true; } catch { return false; }
  });
}
export function setMoves(list: Move[] | undefined) { device = Intl.DateTimeFormat().resolvedOptions().timeZone; moves = validMoves(list) ? list : []; }

/** Nach einem Flug mit dieser Zeit rechnen: So lange davor kann das Telefon schon am neuen Ort gewesen sein, ohne dass die App offen war. */
const BEFORE = 12 * 3600;
/**
 * Ergänzt die Liste, wenn die Uhr des Geräts inzwischen anders geht. `seen` ist der letzte Abruf davor.
 * Nach Westen läuft die Uhr rückwärts. Damit kein Tag doppelt beginnt, gilt die neue Zone dann schon ab der letzten Mitternacht der alten.
 */
export function movesNow(old: Move[] | undefined, now: number, seen: number | null, zone = Intl.DateTimeFormat().resolvedOptions().timeZone): Move[] {
  const last = old?.at(-1);
  if (!old || !last) return [{ from: 0, zone }];
  if (last.zone === zone || offset(last.zone, now) === offset(zone, now)) return old;
  let from = Math.max(last.from + 1, seen !== null && seen < now ? seen : 0, now - BEFORE);
  for (let i = 0; i < 2; i++) { const was = keyOf(wall(from - 1, last.zone)); if (was <= keyOf(wall(from, zone))) break; from = Math.max(last.from + 1, inZone(was, 0, last.zone)); }
  return [...old, { from: Math.floor(from), zone }].slice(-200);
}
