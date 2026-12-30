import { useState } from "react";
import { hours, span } from "../lib/format";
import { BED_STEP, sleepPlan, type Day } from "../lib/metrics";
import type { DayKey, Journal, Profile } from "../lib/model";
import { Empty, quiet, secondary, Section, Value } from "../ui/parts";
import { goalName } from "./marks";

const AIMS = [[1, "Voll erholt"], [0.85, "Normal"], [0.7, "Durchkommen"]] as const;
const two = (n: number) => String(n).padStart(2, "0"), at = (m: number) => `${two(Math.floor(m / 60))}:${two(m % 60)}`;

export function PlannerView({ days, today, profile, setProfile, journal, go }: { journal: Journal; go: (to: string) => void; days: Map<DayKey, Day>; today: DayKey; profile: Profile; setProfile: (p: Profile) => void }) {
  const [share, setShare] = useState<number>(1), plan = sleepPlan(days, profile, journal, today, share);
  if (!plan) return <><h1 className="mt-4 mb-5 text-3xl font-medium">Schlafplaner</h1><Empty>Der Planer braucht mindestens drei Nächte mit dem Strap.</Empty></>;
  const { need } = plan, own = !!need.own, rows: [string, string, number][] = [[goalName(own), own ? "aus deinen letzten 60 Nächten" : "aus dem Profil", need.goal], ["Belastung heute", need.strain ? "Anstrengung braucht mehr Schlaf" : "bis 8 kommt nichts dazu", need.strain], ["Schlafmangel", need.debt ? "die Hälfte dessen, was zuletzt je Nacht fehlte" : "zuletzt fehlte nichts", need.debt], ...(need.nap ? [["Am Tag geschlafen", "zählt zur Nacht dazu, höchstens 1:30 h", -need.nap] as [string, string, number]] : [])];
  return (
    <>
      <h1 className="mt-4 text-3xl font-medium">Schlafplaner</h1>
      <div className="mt-6 text-center"><p className="text-sm text-soft caps">Heute ins Bett um</p><p className="figure text-6xl leading-tight">{at(plan.bed)}</p><p className="text-soft">Damit schläfst du etwa {hours(plan.asleep)} Stunden bis {at(plan.wake)} Uhr. Deine übliche Wachzeit im Bett ist eingerechnet.</p>{plan.later > 0 && <p className="mt-2 text-soft">Für den ganzen Bedarf wäre es {span(plan.later)} früher. Die Bettzeit rückt je Abend höchstens {BED_STEP} Minuten vor, sonst liegst du nur wach.</p>}</div>
      <div className="mt-6 grid grid-cols-3 rounded-2xl bg-panel p-1" role="group" aria-label="Wie erholt du sein willst">
        {AIMS.map(([s, name]) => <button key={s} type="button" aria-pressed={share === s} onClick={() => setShare(s)} className={`min-h-14 rounded-xl px-1 text-sm ${share === s ? "bg-ink font-semibold text-ground" : "text-soft"}`}>{name}<span className="figure block">{Math.round(s * 100)}%</span></button>)}
      </div>
      <label className="mt-3 flex min-h-16 flex-wrap items-center justify-between gap-x-3 rounded-2xl bg-panel px-4 py-2 font-medium">Aufstehen um<input type="time" className="figure min-h-11 rounded-lg border border-field bg-ground px-3 text-xl" value={at(plan.wake)} onChange={(e) => { const [h, m] = e.target.value.split(":").map(Number); if (Number.isFinite(h) && Number.isFinite(m)) setProfile({ ...profile, wake: h * 60 + m }); }} /></label>
      {profile.wake !== null && <button type="button" className={`${quiet} text-sm`} onClick={() => setProfile({ ...profile, wake: null })}>Übliche Zeit nehmen ({at(plan.usualWake)})</button>}
      <Section title="So viel Schlaf brauchst du">
        <dl className="divide-y divide-line rounded-2xl bg-panel px-4">
          {rows.map(([name, note, min], i) => <div key={name} className="flex min-h-16 flex-wrap items-center justify-between gap-x-4 py-2"><dt className="min-w-0">{name}<span className="block text-sm text-soft">{note}</span></dt><dd className="figure text-xl">{i > 0 && min > 0 && "+"}{min < 0 && "−"}<Value text={span(Math.abs(min))} /></dd></div>)}
          <div className="flex min-h-16 flex-wrap items-center justify-between gap-x-4 py-2"><dt className="font-medium">Bedarf heute Nacht</dt><dd className="figure text-3xl text-sleep"><Value text={span(need.total)} /></dd></div>
        </dl>
        <button type="button" className={`${secondary} mt-3 w-full`} onClick={() => go("tagebuch")}>Schlaf am Tag eintragen</button>
        <p className="mt-3 text-sm text-soft">{own ? "Dein Bedarf ist die Dauer, die von deinen letzten 60 Nächten nur jede vierte übertrifft, zwischen 7 und 9 Stunden. " : "Ab 30 Nächten berechnet Pulswerk deinen Bedarf aus deinen eigenen Nächten. "}Die Zuschläge sind eine eigene Schätzung. Steigt deine Belastung heute noch, rückt die Bettzeit nach vorn.</p>
      </Section>
    </>
  );
}
