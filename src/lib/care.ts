import type { DayKey } from "./model";

/** Was sonst still verloren ginge. Erscheint bei den Hinweisen des Tages. */
export type Reminder = { title: string; text: string; to: string };
const HOUR = 3600, DAY = 24 * HOUR;
/** Minutenwerte hält der Strap rund 43 Stunden, darum kommt die Erinnerung mit etwas Vorlauf. */
export const FETCH_AFTER = 30 * HOUR, BACKUP_AFTER = 30 * DAY;
export function remindersOf({ now, stand, backup, cloud, nights }: { now: number; /** Letzter Abruf. */ stand: number | null; backup: number | null; /** Der Online-Abgleich läuft. */ cloud: boolean; nights: number }): Reminder[] {
  const out: Reminder[] = [], since = stand === null ? 0 : now - stand;
  if (since > FETCH_AFTER) out.push({ title: "Strap abrufen", text: since > 43 * HOUR ? `Der letzte Abruf ist ${Math.round(since / DAY)} Tage her. Puls und Schritte je Minute hält der Strap nur etwa 43 Stunden, Nächte länger.` : "Puls und Schritte je Minute hält der Strap nur etwa 43 Stunden. Verbinde ihn heute noch.", to: "mehr/strap" });
  if (!cloud && nights >= 7 && (backup === null || now - backup > BACKUP_AFTER)) out.push({ title: "Daten sichern", text: `${backup === null ? "Deine Werte liegen nur auf diesem Gerät." : "Deine letzte Sicherung ist über einen Monat alt."} Speichere eine Sicherung oder schalte den Online-Abgleich ein.`, to: "mehr/daten" });
  return out;
}
/** Ein abgehakter Hinweis zur Sicherung bleibt eine Woche still, der zum Abruf einen Tag. */
export const quietFor = (title: string) => (title === "Daten sichern" ? 7 : 1);
export const isQuiet = (read: Record<DayKey, string[]>, keys: DayKey[], title: string) => keys.slice(0, quietFor(title)).some((k) => read[k]?.includes(title));

/** Bittet den Browser, die Daten nicht von selbst zu löschen, wenn der Platz knapp wird. Null, wo es das nicht gibt. */
export async function keepStorage(ask: boolean): Promise<boolean | null> {
  try { const s = navigator.storage; if (!s?.persisted) return null; return (await s.persisted()) || (ask && !!s.persist && (await s.persist())); } catch { return null; }
}
