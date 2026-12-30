import { useState } from "react";
import { hours, span } from "../lib/format";
import { tonight, type Day } from "../lib/metrics";
import type { DayKey, Profile } from "../lib/model";
import { Empty, quiet, Section, Value } from "../ui/parts";
import { Back } from "./activities";

const AIMS = [[1, "Voll erholt"], [0.85, "Normal"], [0.7, "Durchkommen"]] as const;
const two = (n: number) => String(n).padStart(2, "0"), at = (m: number) => `${two(Math.floor(m / 60))}:${two(m % 60)}`;

export function PlannerView({ days, today, profile, setProfile, back }: { days: Map<DayKey, Day>; today: DayKey; profile: Profile; setProfile: (p: Profile) => void; back: () => void }) {
  const [share, setShare] = useState<number>(1), strain = days.get(today)?.strain ?? 0;
  const plan = tonight([...days.values()].flatMap((d) => d.sleep ?? []), profile.sleepGoal, strain, profile.wake, share);
  if (!plan) return <><Back onClick={back} /><h1 className="mt-2 mb-5 text-2xl font-medium">Schlafplaner</h1><Empty>Der Planer braucht mindestens drei Nächte mit dem Strap.</Empty></>;
  const { need } = plan, rows: [string, string, number][] = [["Dein Schlafziel", "aus dem Profil", need.goal], ["Belastung heute", need.strain ? "Anstrengung braucht mehr Schlaf" : "bis 8 kommt nichts dazu", need.strain], ["Schlafmangel", need.debt ? "die Hälfte dessen, was zuletzt je Nacht fehlte" : "zuletzt fehlte nichts", need.debt]];
  return (
    <>
      <Back onClick={back} />
      <h1 className="mt-2 text-2xl font-medium">Schlafplaner</h1>
      <div className="mt-6 text-center"><p className="text-sm text-soft caps">Heute ins Bett um</p><p className="figure text-7xl leading-tight">{at(plan.bed)}</p><p className="text-soft">Damit schläfst du etwa {hours(plan.asleep)} Stunden bis {at(plan.wake)} Uhr. Deine übliche Wachzeit im Bett ist eingerechnet.</p></div>
      <div className="mt-6 grid grid-cols-3 rounded-2xl bg-panel p-1" role="group" aria-label="Wie erholt du sein willst">
        {AIMS.map(([s, name]) => <button key={s} type="button" aria-pressed={share === s} onClick={() => setShare(s)} className={`min-h-14 rounded-xl px-1 text-sm ${share === s ? "bg-ink font-semibold text-ground" : "text-soft"}`}>{name}<span className="figure block">{Math.round(s * 100)}%</span></button>)}
      </div>
      <label className="mt-3 flex min-h-16 flex-wrap items-center justify-between gap-x-3 rounded-2xl bg-panel px-4 py-2 font-medium">Aufstehen um<input type="time" className="figure min-h-11 rounded-lg border border-field bg-ground px-3 text-xl" value={at(plan.wake)} onChange={(e) => { const [h, m] = e.target.value.split(":").map(Number); if (Number.isFinite(h) && Number.isFinite(m)) setProfile({ ...profile, wake: h * 60 + m }); }} /></label>
      {profile.wake !== null && <button type="button" className={`${quiet} text-sm`} onClick={() => setProfile({ ...profile, wake: null })}>Übliche Zeit nehmen ({at(plan.usualWake)})</button>}
      <Section title="So viel Schlaf brauchst du">
        <dl className="divide-y divide-line rounded-2xl bg-panel px-4">
          {rows.map(([name, note, min], i) => <div key={name} className="flex min-h-16 flex-wrap items-center justify-between gap-x-4 py-2"><dt className="min-w-0">{name}<span className="block text-sm text-soft">{note}</span></dt><dd className="figure text-2xl">{i > 0 && min > 0 && "+"}<Value text={span(min)} /></dd></div>)}
          <div className="flex min-h-16 flex-wrap items-center justify-between gap-x-4 py-2"><dt className="font-medium">Bedarf heute Nacht</dt><dd className="figure text-3xl text-sleep"><Value text={span(need.total)} /></dd></div>
        </dl>
        <p className="mt-3 text-sm text-soft">Die Zuschläge sind eine eigene Schätzung. Steigt deine Belastung heute noch, rückt die Bettzeit nach vorn.</p>
      </Section>
    </>
  );
}
