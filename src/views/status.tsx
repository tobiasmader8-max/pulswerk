import { Bandage, Check, ChevronsUpDown, Timer, TreePalm } from "lucide-react";
import { useState } from "react";
import { feel } from "../lib/haptics";
import { shiftDay, type DayKey } from "../lib/model";
import { STATUS, type Status, type StatusKind } from "../lib/status";
import { Drawer } from "../ui/drawer";

const COLOR: Record<StatusKind, string> = { aktiv: "var(--color-gut)", krank: "var(--color-warm)", verletzt: "var(--color-bad)", pausiert: "var(--color-curve)" };
/** Laufende Person und Bett aus den Material Icons (Apache 2.0). */
const SHAPE: Partial<Record<StatusKind, string>> = {
  aktiv: "M13.49 5.48c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm-3.6 13.9l1-4.4 2.1 2v6h2v-7.5l-2.1-2 .6-3c1.3 1.5 3.3 2.5 5.5 2.5v-2c-1.9 0-3.5-1-4.3-2.4l-1-1.6c-.4-.6-1-1-1.7-1-.3 0-.5.1-.8.1l-5.2 2.2v4.7h2v-3.4l1.8-.7-1.6 8.1-4.9-1-.4 2 7 1.4z",
  krank: "M7 13c1.66 0 3-1.34 3-3S8.66 7 7 7s-3 1.34-3 3 1.34 3 3 3zm12-6h-8v7H3V5H1v15h2v-3h18v3h2v-9c0-2.21-1.79-4-4-4z",
};
export function StatusIcon({ kind, className = "size-6" }: { kind: StatusKind; className?: string }) {
  const path = SHAPE[kind];
  return <span className="grid place-items-center" style={{ color: COLOR[kind] }}>{path ? <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden><path d={path} /></svg> : kind === "verletzt" ? <Bandage className={`${className} -rotate-45`} aria-hidden /> : <TreePalm className={className} aria-hidden />}</span>;
}

/** Tage nach heute, die der Status noch gilt. */
const SPANS: [string, string][] = [["", "Bis zur Änderung"], ["0", "Nur heute"], ["2", "3 Tage"], ["6", "1 Woche"], ["13", "2 Wochen"]];
const dateText = (key: DayKey) => new Date(`${key}T12:00:00Z`).toLocaleDateString("de-DE", { day: "numeric", month: "long", timeZone: "UTC" });

/** Wählt, ob die Person aktiv, krank, verletzt oder in einer Auszeit ist. Gilt erst mit dem Haken. */
export function StatusSheet({ now, today, save, close }: { /** Null heißt aktiv. */ now: Status | null; today: DayKey; save: (kind: StatusKind, until?: DayKey) => void; close: () => void }) {
  const was = now?.kind ?? "aktiv", kept = now?.until ? "bleibt" : "", [kind, setKind] = useState<StatusKind>(was), [span, setSpan] = useState(kept), free = kind === "aktiv";
  const spans: [string, string][] = now?.until && kind === was ? [["bleibt", `Bis ${dateText(now.until)}`], ...SPANS] : SPANS, label = free ? "Bis zur Änderung" : spans.find(([v]) => v === span)?.[1];
  const pick = (k: StatusKind) => { feel("auswahl"); setKind(k); setSpan(k === was ? kept : ""); };
  const changed = kind !== was || (!free && span !== kept);
  const done = () => { feel("erfolg"); save(kind, free || span === "" ? undefined : span === "bleibt" ? now!.until : shiftDay(today, Number(span))); };
  return (
    <Drawer title="Aktivitätsstatus" close={close} float={{ label: "Status übernehmen", run: done, disabled: !changed }}>
      <fieldset className="mt-4 space-y-3"><legend className="sr-only">Wie geht es dir?</legend>
        {STATUS.map((s) => (
          <label key={s.kind} className="flex min-h-17 cursor-pointer items-center gap-4 rounded-full bg-raised py-2.5 pr-5 pl-4 outline-ink has-checked:outline-2 has-focus-visible:outline-4">
            <span className="grid size-10 shrink-0 place-items-center rounded-full" style={{ background: `color-mix(in srgb, ${COLOR[s.kind]} 20%, transparent)` }}><StatusIcon kind={s.kind} className="size-5.5" /></span>
            <span className="min-w-0 flex-1"><span className="block leading-snug font-medium">{s.name}</span><span className="block text-sm leading-snug text-ink/75">{s.note}</span></span>
            <input type="radio" name="status" className="peer sr-only" checked={s.kind === kind} onChange={() => pick(s.kind)} />
            <span className="grid size-6 shrink-0 place-items-center rounded-full border-2 border-field text-transparent peer-checked:border-ink peer-checked:bg-ink peer-checked:text-ground" aria-hidden><Check className="size-4" strokeWidth={3} /></span>
          </label>
        ))}
      </fieldset>
      <label className={`relative mt-3 flex min-h-13 items-center gap-3 rounded-full bg-raised px-5 has-focus-visible:outline-2 ${free ? "opacity-50" : ""}`}>
        <Timer className="size-5" aria-hidden /><span className="flex-1 font-medium">Status behalten</span><span className="text-ink/75" aria-hidden>{label}</span>{!free && <ChevronsUpDown className="-ml-1.5 size-4" aria-hidden />}
        <select className="absolute inset-0 size-full cursor-pointer text-base opacity-0 disabled:cursor-default" aria-label="Wie lange der Status gilt" disabled={free} value={free ? "" : span} onChange={(e) => { feel("auswahl"); setSpan(e.target.value); }}>{spans.map(([v, name]) => <option key={v} value={v}>{name}</option>)}</select>
      </label>
    </Drawer>
  );
}
