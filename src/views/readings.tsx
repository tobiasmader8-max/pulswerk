import { ArrowRight, Check, ChartNoAxesColumn, ChevronRight, HeartPulse, Moon, Sparkles } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { BAD_KEY, describe, loadCoachKey } from "../lib/coach";
import { demandOf, type Demand } from "../lib/demand";
import { knownText } from "../lib/knowledge";
import { fallText } from "../lib/cooldown";
import { fine, hours, num, span } from "../lib/format";
import { bandOf, type Day } from "../lib/metrics";
import { dayKey, type Data, type DayKey, type Profile } from "../lib/model";
import { describeWorkout, fits, nightId, nightOf, nightOver, SETTLE, tick, useReadings, workoutId, workoutOf, worthwhile, write, type Kind, type Point, type Reading } from "../lib/readings";
import { dayOver } from "../lib/rest";
import { nameOf } from "../lib/sports";
import { BAND_COLOR, secondary, SportIcon } from "../ui/parts";
import { Stack } from "../ui/stack";

type Part = { icon: ReactNode; name: string; color: string; values: (string | false | null)[] };
type Item = Day["workouts"][number];
type Source = { days: Map<DayKey, Day>; data: Data; profile: Profile; demo: boolean };

/** Ohne Coach steht auf der Karte nur ein Hinweis. Der bleibt nach dem Abhaken für immer weg. */
const tickId = (kind: Kind, id: string) => (loadCoachKey() ? id : `hinweis-${kind}`);

/** Links das Stichwort, rechts der kurze Satz dazu. */
export const Points = ({ list, arrow = false }: { list: Point[]; arrow?: boolean }) => <ul className="mt-2 space-y-2">{list.map((p) => <li key={p.stichwort + p.text} className="flex gap-2.5">{arrow ? <ArrowRight className="mt-1 size-4 shrink-0" aria-hidden /> : <span className="mt-2.5 ml-1.5 mr-1 size-1.5 shrink-0 rounded-full bg-field" aria-hidden />}<span className="min-w-0"><b className="block leading-snug font-medium">{p.stichwort}</b><span className="block leading-snug text-pretty text-soft">{p.text}</span></span></li>)}</ul>;

/** Steht bei jedem Text der KI, auf der Übersicht wie auf den Seiten. */
export const AiNote = () => <p className="mt-2 text-sm text-soft">Von einer KI geschrieben, kann falsch sein.</p>;

export type Shown = { on: boolean; running: boolean; error?: string; reading: Reading | null; start: () => void };
/** Der Text der KI zu einer Nacht oder Aktivität. `auto`: entsteht von selbst, sobald ihn eine Ansicht braucht. */
function useReading(kind: Kind, id: string, of: string, facts: () => string, auto: boolean, demand?: () => Demand | null): Shown {
  const { stored, busy, errors } = useReadings(), on = loadCoachKey() !== "";
  const running = busy.includes(id), error = errors[id], reading = fits(stored[id], of) ? stored[id].reading : null, start = () => write(kind, id, of, facts, demand);
  const needed = auto && on && !reading && !running && !error;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- nur der Wechsel zu „jetzt nötig“ zählt
  useEffect(() => { if (needed) start(); }, [needed]);
  return { on, running, error, reading, start };
}
export const useNight = (day: Day, source: Source, ready: boolean) => useReading("nacht", nightId(day), nightOf(day), () => factsOf(source), ready && !source.demo, wanted(day, source));
const wanted = (day: Day, { days, profile }: Source) => () => { const now = Date.now() / 1000; return day.key === dayKey(now) ? demandOf(day, days, profile, now) : null; };
export const useWorkout = (item: Item, source: Source, ready: boolean) => useReading("training", workoutId(item), workoutOf(item), () => `${factsOf(source)}\n\n${describeWorkout(item, source.days)}`, ready && !source.demo);

/** `auto`: entsteht von selbst, sonst auf Tipp. `check`: lässt sich abhaken und ist dann weg. */
function Card({ kind, id, of, title, parts, facts, demand, auto, check, go }: { demand?: () => Demand | null; kind: Kind; id: string; of: string; title: string; parts: [Part, Part]; facts: () => string; auto: boolean; check: boolean; go: (to: string) => void }) {
  const { on, running, error, reading, start } = useReading(kind, id, of, facts, auto, demand);
  return (
    <section className="rounded-2xl bg-panel p-4" aria-busy={running}>
      <div className="flex items-start justify-between gap-3">
        <h3 className="flex min-h-11 items-center gap-2 text-sm caps"><Sparkles className="size-4 shrink-0 text-soft" aria-hidden />{title}</h3>
        {check && !running && <button type="button" className="grid size-11 shrink-0 place-items-center rounded-xl bg-raised" aria-label={`${title}: gelesen, ausblenden`} onClick={() => tick(tickId(kind, id))}><Check className="size-5" strokeWidth={3} aria-hidden /></button>}
      </div>
      {reading ? (
        <>
          <p className="mt-1 text-xl leading-snug font-medium text-pretty"><span className="sr-only">Einschätzung der KI: </span>{reading.fazit}</p>
          <div className="mt-4 divide-y divide-line">
            {parts.map((p, i) => (
              <div key={p.name} className="py-3 first:pt-0">
                <p className="flex flex-wrap items-center gap-x-2 text-sm font-semibold"><span style={{ color: p.color }}>{p.icon}</span>{p.name}<span className="ml-auto font-normal text-soft tabular-nums">{p.values.filter(Boolean).join(" · ")}</span></p>
                <Points list={reading.teile[i]} />
              </div>
            ))}
            <div className="pt-3"><p className="text-sm font-semibold">{kind === "nacht" ? "Für heute" : "Wie es weitergeht"}</p><Points list={reading.tipps} arrow /></div>
          </div>
          <AiNote />
        </>
      ) : running ? <p className="mt-1 text-soft" role="status">{kind === "nacht" ? "Schaut sich deine Nacht an …" : "Schaut sich deine Aktivität an …"}</p>
        : error ? <><p className="mt-1 text-soft" role="alert">{error}</p><button type="button" className={`${secondary} mt-3`} onClick={error === BAD_KEY ? () => go("coach/einrichten") : start}>{error === BAD_KEY ? "Schlüssel neu eintragen" : "Erneut versuchen"}</button></>
          : on ? <button type="button" className={`${secondary} mt-1`} onClick={start}>{kind === "nacht" ? "Analyse erstellen" : "Einblick erstellen"}</button>
            : <button type="button" className="flex min-h-11 w-full items-center gap-3 text-left text-soft" onClick={() => go("coach/einrichten")}><span className="flex-1">{kind === "nacht" ? "Schalte den Coach ein, dann fasst dir eine KI jeden Morgen Schlaf und Erholung zusammen." : "Schalte den Coach ein, dann ordnet dir eine KI diese Aktivität ein."}</span><ChevronRight className="size-5 shrink-0" aria-hidden /></button>}
    </section>
  );
}

const factsOf = ({ days, data, profile, demo }: Source) => (demo ? "Achtung: Das sind erfundene Beispieldaten.\n" : `${knownText()}\n\n`) + describe(days, data, profile, dayKey(Date.now() / 1000));

/** Auf der Übersicht liegen die Einblicke hintereinander, der neueste vorn. */
export function ReadingStack({ day, latest, ...rest }: Source & { day: Day; latest: Item | null; go: (to: string) => void }) {
  const { read } = useReadings(), wait = latest ? latest.workout.end + SETTLE - Date.now() / 1000 : 0, [, later] = useState(0);
  useEffect(() => { if (wait <= 0) return; const t = setTimeout(() => later((n) => n + 1), wait * 1000 + 500); return () => clearTimeout(t); }, [wait]);
  const open = (kind: Kind, id: string) => !read.includes(tickId(kind, id)), items: { id: string; node: ReactNode }[] = [];
  if (latest && wait <= 0 && worthwhile(latest) && open("training", workoutId(latest))) items.push({ id: workoutId(latest), node: <WorkoutReading item={latest} check {...rest} /> });
  // Tipps für den Tag helfen abends nicht mehr. Auf der Schlafseite bleiben die Werte.
  if (day.sleep && nightOver(day) && !dayOver(Date.now() / 1000) && open("nacht", nightId(day))) items.push({ id: nightId(day), node: <NightReading day={day} {...rest} /> });
  return <>{items.length > 0 && <h2 className="sr-only">Einblicke</h2>}<Stack items={items} className="mt-3" /></>;
}

function NightReading({ day, go, ...source }: Source & { day: Day; go: (to: string) => void }) {
  if (!day.sleep) return null;
  const s = day.sleep, r = day.recovery?.score ?? null;
  return <Card kind="nacht" id={nightId(day)} of={nightOf(day)} title="Analyse am Morgen" facts={() => factsOf(source)} demand={wanted(day, source)} auto={!source.demo} check go={go} parts={[
    { icon: <Moon className="size-4 fill-current" aria-hidden />, name: "Schlaf", color: "var(--color-sleep)", values: [`${hours(s.asleep)} h`, day.sleepScore !== null && `${day.sleepScore} %`] },
    { icon: <HeartPulse className="size-4" aria-hidden />, name: "Erholung", color: r === null ? "var(--color-soft)" : BAND_COLOR[bandOf(r)], values: [r !== null && `${r} %`, s.hrv !== null && `HRV ${fine(s.hrv)}`, s.rhr !== null && `Ruhepuls ${fine(s.rhr)}`] },
  ]} />;
}

/** `check` auf der Übersicht. Auf der Seite der Aktivität bleibt der Einblick stehen. */
export function WorkoutReading({ item, check = false, go, ...source }: Source & { item: Item; check?: boolean; go: (to: string) => void }) {
  const { workout: w, stats: s } = item;
  return <Card key={w.id} kind="training" id={workoutId(item)} of={workoutOf(item)} title={check ? `Einblick: ${nameOf(w)}` : "Einblick"} facts={() => `${factsOf(source)}\n\n${describeWorkout(item, source.days)}`} auto={check && !source.demo} check={check} go={go} parts={[
    { icon: <SportIcon sport={w.sport} className="size-4" />, name: "Diese Einheit", color: "var(--color-strain)", values: [span(s.active / 60), s.strain !== null && `Belastung ${num(s.strain, 1)}`] },
    { icon: <ChartNoAxesColumn className="size-4" aria-hidden />, name: "Im Vergleich", color: "var(--color-gut)", values: [s.average !== null && `Ø ${s.average} bpm`, s.cooldown && `Erholung ${fallText(s.cooldown.drop[0]!)}`] },
  ]} />;
}
