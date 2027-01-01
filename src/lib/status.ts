import type { DayKey } from "./model";

/** Wie es der Person gerade geht. Steuert Ziel, Ratschläge und den Coach. */
export type StatusKind = "aktiv" | "krank" | "verletzt" | "pausiert";
export const STATUS: { kind: StatusKind; name: string; note: string }[] = [
  { kind: "aktiv", name: "Aktiv", note: "Aktiv und gesund bleiben" },
  { kind: "krank", name: "Krank", note: "Von Krankheit erholen" },
  { kind: "verletzt", name: "Verletzt", note: "Erholung von einer Verletzung" },
  { kind: "pausiert", name: "Pausiert", note: "Auszeit vom Training nehmen" },
];
/** Gilt ab `from`, bis der nächste Eintrag beginnt oder `until` vorbei ist. So behalten alte Tage ihren Status. */
export type Status = { from: DayKey; kind: StatusKind; /** Letzter Tag. Fehlt er, gilt der Status bis zur Änderung. */ until?: DayKey };

/** Der Eintrag, der an diesem Tag gilt. Null heißt aktiv. */
export function statusOn(list: Status[] | undefined, day: DayKey): Status | null {
  const s = list?.findLast((x) => x.from <= day);
  return !s || s.kind === "aktiv" || (s.until && day > s.until) ? null : s;
}
/** Setzt den Status ab heute. Wer denselben nur verlängert, behält den ersten Tag. */
export function withStatus(list: Status[] | undefined, today: DayKey, kind: StatusKind, until?: DayKey): Status[] {
  const now = statusOn(list, today), from = now?.kind === kind ? now.from : today, rest = (list ?? []).filter((s) => s.from < from);
  if (kind === "aktiv") return statusOn(rest, today) ? [...rest, { from: today, kind }] : rest;
  return [...rest, { from, kind, ...(until && { until }) }].slice(-100);
}
const DAY = /^\d{4}-\d\d-\d\d$/;
export const validStatus = (x: unknown): x is Status[] => Array.isArray(x) && x.length <= 100 && x.every((s: Status, i) => !!s && DAY.test(s.from) && STATUS.some((k) => k.kind === s.kind) && (s.until === undefined || (DAY.test(s.until) && s.until >= s.from)) && (!i || s.from > x[i - 1].from));
