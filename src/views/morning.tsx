import { ArrowRight, ChevronRight, HeartPulse, Moon, Sparkles } from "lucide-react";
import { useEffect, type ReactNode } from "react";
import { describe, loadCoachKey } from "../lib/coach";
import { hours, num } from "../lib/format";
import { bandOf, type Day } from "../lib/metrics";
import type { Data, DayKey, Profile } from "../lib/model";
import { analyse, fits, over, useMorning } from "../lib/morning";
import { BAND_COLOR, secondary } from "../ui/parts";

/** Analyse der letzten Nacht. Mit eigenen Werten entsteht sie einmal am Morgen von selbst, bei Beispielen erst auf Tipp. */
export function MorningCard({ day, days, data, profile, demo, go }: { day: Day; days: Map<DayKey, Day>; data: Data; profile: Profile; demo: boolean; go: (to: string) => void }) {
  const { stored, busy, error } = useMorning(), ready = over(day), current = fits(stored, day), on = loadCoachKey() !== "";
  const run = () => void analyse(day, () => (demo ? "Achtung: Das sind erfundene Beispieldaten.\n" : "") + describe(days, data, profile, day.key), !demo);
  const auto = on && ready && !current && !busy && !error && !demo;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- nur der Wechsel zu „jetzt nötig“ zählt
  useEffect(() => { if (auto) run(); }, [auto]);
  if (!day.sleep || !ready) return null;
  const s = day.sleep, r = day.recovery?.score ?? null, m = current ? stored!.morning : null;
  return (
    <section className="mt-3 rounded-2xl bg-panel p-4" aria-busy={busy}>
      <h3 className="flex items-center gap-2 text-sm caps"><Sparkles className="size-4 text-soft" aria-hidden />Analyse am Morgen</h3>
      {m ? (
        <>
          <p className="mt-3 text-xl leading-snug font-medium text-pretty">{m.fazit}</p>
          <div className="mt-4 divide-y divide-line">
            <Part icon={<Moon className="size-4 fill-current" aria-hidden />} name="Schlaf" color="var(--color-sleep)" values={[`${hours(s.asleep)} h`, day.sleepScore !== null && `Wert ${day.sleepScore}`]} text={m.schlaf} />
            <Part icon={<HeartPulse className="size-4" aria-hidden />} name="Erholung" color={r === null ? "var(--color-soft)" : BAND_COLOR[bandOf(r)]} values={[r !== null && `${r} %`, s.hrv !== null && `HRV ${num(s.hrv)}`, s.rhr !== null && `Ruhepuls ${num(s.rhr)}`]} text={m.erholung} />
            <div className="pt-3"><p className="text-sm font-semibold">Für heute</p><ul className="mt-1.5 space-y-1.5">{m.tipps.map((t) => <li key={t} className="flex gap-2 text-pretty text-soft"><ArrowRight className="mt-1 size-4 shrink-0 text-ink" aria-hidden />{t}</li>)}</ul></div>
          </div>
        </>
      ) : busy ? <p className="mt-3 text-soft" role="status">Schaut sich deine Nacht an …</p>
        : error ? <><p className="mt-3 text-soft" role="alert">{error}</p><button type="button" className={`${secondary} mt-3`} onClick={run}>Erneut versuchen</button></>
          : on ? <button type="button" className={`${secondary} mt-3`} onClick={run}>Analyse erstellen</button>
            : <button type="button" className="mt-2 flex min-h-11 w-full items-center gap-3 text-left text-soft" onClick={() => go("coach")}><span className="flex-1">Schalte den Coach ein, dann fasst dir eine KI jeden Morgen Schlaf und Erholung zusammen.</span><ChevronRight className="size-5 shrink-0" aria-hidden /></button>}
    </section>
  );
}

function Part({ icon, name, color, values, text }: { icon: ReactNode; name: string; color: string; values: (string | false)[]; text: string }) {
  return (
    <div className="py-3 first:pt-0">
      <p className="flex flex-wrap items-center gap-x-2 text-sm font-semibold"><span style={{ color }}>{icon}</span>{name}<span className="ml-auto font-normal text-soft tabular-nums">{values.filter(Boolean).join(" · ")}</span></p>
      <p className="mt-1.5 text-pretty text-soft">{text}</p>
    </div>
  );
}
