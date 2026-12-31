import { Minus, Pencil } from "lucide-react";
import { useState, type ReactNode } from "react";
import { clock, dayName, fine, num } from "../lib/format";
import { pairsOf, placeText } from "../lib/pairs";
import { feel } from "../lib/haptics";
import { stressBand, stressOf, zoneBounds, type Day } from "../lib/metrics";
import type { Data, DayKey, Profile } from "../lib/model";
import { adviceFor } from "../lib/rest";
import { pulseScale, SignalChart, zoneSteps } from "../ui/charts";
import { Drawer } from "../ui/drawer";
import { ScatterChart } from "../ui/scatter";
import { Arrow, button, enough, OpenCard, spanText, Stat, STRESS_COLOR } from "../ui/parts";
import { Reorder } from "../ui/reorder";
import { Track } from "../ui/sheet";
import { average } from "../ui/trend";
import { StressCurve } from "./health";
import { before, vitalTone } from "./home";
import { EfficiencyCard, formatOf, GROUPS, isVital, MARKS, NeedCard, RhythmCard, runningNote, settled, shortOf, StressCard, TrendArrow, TrendCard, type Group, type MarkId } from "./marks";
import { Hypnogram } from "./sleep";

type Source = { day: Day; days: Map<DayKey, Day>; data: Data; profile: Profile; today: boolean; go: (to: string) => void };
type Extra = { name: string; group: Group; node: (s: Source & { past: Day[] }) => ReactNode };

const Panel = ({ title, open, children }: { title: string; open: () => void; children: ReactNode }) => (
  <OpenCard title={title} open={open}>{children}</OpenCard>
);
const None = ({ children }: { children: string }) => <p className="text-soft">{children}</p>;

/** Karten der einzelnen Seiten, die mehr zeigen als einen Wochenverlauf. */
const EXTRAS: Record<string, Extra> = {
  ziel: { name: "Tagesziel Belastung", group: "belastung", node: ({ day, days, today, go }) => {
    const a = today ? adviceFor(day, days, Date.now() / 1000) : null;
    if (!a) return null;
    return <Panel title="Tagesziel Belastung" open={() => go("belastung")}>{!a.target ? <None>{a.text}</None> : <>
      <p className="flex items-baseline justify-between"><span className="figure text-3xl">{a.target[0] ? `${a.target[0]} bis ${a.target[1]}` : `Bis ${a.target[1]}`}</span><span className="text-soft">bisher <b className="figure text-xl text-ink">{num(day.strain ?? 0, 1)}</b></span></p>
      <Track className="mt-3" share={(day.strain ?? 0) / 21} range={[a.target[0] / 21, a.target[1] / 21]} mark={(a.target[0] + a.target[1]) / 42} color="var(--color-strain)" /><p className="mt-2 text-soft">{a.text}</p></>}</Panel>;
  } },
  tagpuls: { name: "Puls über den Tag", group: "belastung", node: ({ day, data, profile, go }) => { const hr = data.minutes.pulse(day.start, day.end); return (
    <Panel title="Puls über den Tag" open={() => go("belastung")}>{hr.length > 1 ? <SignalChart key={day.key} from={day.start} to={day.end} points={hr} scale={pulseScale(hr)} color="var(--color-curve)" label="Puls über den Tag" idle={day.workouts.length ? "Aktivitäten hinterlegt" : "Heute ohne Aktivität"} format={(x) => `${num(x)} bpm`} edges={[]} hoursAt={[0, 0.25, 0.5, 0.75, 1].map((p) => day.start + p * (day.end - day.start))} spans={day.workouts.map(({ workout: w }) => ({ start: w.start, end: Math.min(w.end, day.end), color: "#fff" }))} steps={zoneSteps(zoneBounds(profile))} /> : <None>Für diesen Tag liegt kein Puls je Minute vor.</None>}</Panel>
  ); } },
  stress: { name: "Stressmonitor", group: "erholung", node: ({ day, days, data, today, go }) => {
    const s = stressOf(day, data), v = today ? s.now?.value ?? null : s.average, band = v === null ? null : stressBand(v);
    return <Panel title="Stressmonitor" open={() => go("stress")}>{s.total > 0 ? <><p className="mb-2 flex items-baseline justify-between gap-3 text-sm text-soft"><span>{today && s.now ? `Zuletzt ${clock(s.now.time)}` : "Tagesschnitt"}</span>{band && <span className="caps" style={{ color: STRESS_COLOR[band] }}>{band}<b className="figure ml-2 text-xl text-ink">{num(v!, 1)}</b></span>}</p><StressCurve day={day} days={days} points={s.points} /></> : <None>Für diesen Tag hat der Strap keinen Stress gemessen.</None>}</Panel>;
  } },
  hrvpuls: { name: "HRV und Ruhepuls", group: "erholung", node: ({ day, days, go }) => {
    const nights = pairsOf([...before(days, day.key, 59), day]), own = nights.at(-1)?.key === day.key ? nights.at(-1)! : null, on = dayName(day.key);
    return <Panel title="HRV und Ruhepuls" open={() => go("wert/hrv")}>{nights.length < 3 ? <None>Dafür braucht es mindestens drei Nächte mit HRV und Ruhepuls.</None> : <>
      <ScatterChart key={day.key} points={nights.map((n) => ({ key: n.key, label: dayName(n.key), x: n.rhr, y: n.hrv }))} lit={own?.key ?? null} x={{ name: "Ruhepuls", format: (v) => `${fine(v)} bpm` }} y={{ name: "HRV", format: (v) => `${fine(v)} ms` }} />
      <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-soft">{own && <span className="flex items-center gap-2"><span className="size-3 rounded-full bg-ink" aria-hidden />{on}</span>}<span className="flex items-center gap-2"><span className="size-3 rounded-full bg-curve" aria-hidden />{own ? "Nächte davor, ältere blasser" : "Nächte, ältere blasser"}</span><span className="flex items-center gap-2"><span className="w-4 border-t-2 border-dashed border-soft" aria-hidden />Dein Schnitt</span></p>
      {own && nights.length >= 7 && <p className="mt-3 text-pretty">{placeText(own, nights.slice(0, -1))}</p>}</>}</Panel>;
  } },
  nachtpuls: { name: "Puls in der Nacht", group: "schlaf", node: ({ day, data, go }) => {
    const n = day.sleep?.night, from = (n?.start ?? 0) - 1800, to = (n?.end ?? 0) + 1800, hr = n ? data.minutes.pulse(from, to) : [];
    return <Panel title="Puls in der Nacht" open={() => go("schlaf")}>{n && hr.length > 1 ? <SignalChart key={n.start} from={from} to={to} points={hr} scale={pulseScale(hr)} color="var(--color-curve)" label={`Puls in der Nacht von ${clock(n.start)} bis ${clock(n.end)}`} idle="Zwischen den Linien hast du geschlafen" format={(v) => `${num(v)} bpm`} solid={[n.start, n.end]} edges={[{ time: n.start, text: clock(n.start) }, { time: n.end, text: clock(n.end) }]} /> : <None>Für diese Nacht liegt kein Puls je Minute vor.</None>}</Panel>;
  } },
  phasen: { name: "Schlafphasen", group: "schlaf", node: ({ day, go }) => <Panel title="Schlafphasen" open={() => go("schlaf")}>{day.sleep?.night.stages.length ? <Hypnogram day={day} chosen={null} /> : <None>Für diese Nacht liegen keine Schlafphasen vor.</None>}</Panel> },
  bedarfkarte: { name: "Geschlafen gegen gebraucht", group: "schlaf", node: ({ day, past, go }) => day.sleep && <div className="*:mt-0!"><NeedCard day={day} past={past} go={go} /></div> },
  zeiten: { name: "Schlafzeiten", group: "schlaf", node: ({ day, days, past, go }) => day.sleep && <div className="*:mt-0!"><RhythmCard day={day} days={days} past={past} go={go} /></div> },
  wachzeit: { name: "Schlaf und Wachzeit", group: "schlaf", node: ({ day, past, go }) => day.sleep && <div className="*:mt-0!"><EfficiencyCard day={day} past={past} go={go} /></div> },
  stressnacht: { name: "Stress in der Nacht", group: "schlaf", node: ({ day, data, past, go }) => day.sleep && <div className="*:mt-0!"><StressCard day={day} data={data} past={past} go={go} /></div> },
};

/** `w:` zeigt einen Wert, `g:` seinen Wochenverlauf, `k:` eine ganze Karte. */
const FIRST = ["k:ziel", "w:hrv", "w:rhr", "w:schlafwert", "w:konstanz", "w:dauer", "w:steps", "k:stress"];
const has = (o: object, id: string) => Object.prototype.hasOwnProperty.call(o, id);
const known = (id: string) => (id[0] === "k" ? has(EXTRAS, id.slice(2)) : /^[wg]:/.test(id) && has(MARKS, id.slice(2)));
const titleOf = (id: string) => { const key = id.slice(2); if (id[0] === "k") return EXTRAS[key].name; const m = MARKS[key as MarkId]; return m.long ?? m.name; };
const GROUP_NAMES: [Group, string][] = [["schlaf", "Schlaf"], ["erholung", "Erholung"], ["belastung", "Belastung"]];

function ValueRow({ id, day, days, past, go }: Source & { id: MarkId; past: Day[] }) {
  const m = MARKS[id], v = m.pick(day), usual = average(past.map(m.pick)), show = (x: number) => (isVital(id) ? shortOf(m)(x) : id === "dauer" ? `${shortOf(m)(x)} h` : formatOf(m)(x));
  return <Stat icon={m.icon} name={m.name} value={v === null ? "–" : show(v)} usual={usual === null ? undefined : show(usual)} onClick={() => go(`wert/${id}`)} trend={!settled(id, day.key) && <TrendArrow id={id} past={past} least={m.own ? 10 ** -m.own.digits : 5} />}
    arrow={settled(id, day.key) && v !== null && usual !== null && <Arrow young={!enough(past.length)} value={v} usual={usual} good={m.good} least={m.steps ? 1 : m.own ? 10 ** -m.own.digits : 5} tone={isVital(id) ? vitalTone(id as "hrv", day, days) : undefined} />} />;
}

export function Board({ chosen, change, ...s }: Source & { /** Fehlt, solange nichts angepasst ist. */ chosen?: string[]; change: (ids: string[]) => void }) {
  const [open, setOpen] = useState(false), ids = (chosen ?? FIRST).filter(known), past = before(s.days, s.day.key, 30), all = { ...s, past };
  return (
    <section className="mt-9">
      <div className="mb-3 flex items-center justify-between gap-3"><h2 className="text-xl font-medium">Mein Dashboard</h2><button type="button" className="-mr-1 flex min-h-11 items-center gap-2 px-1 text-sm caps" aria-label="Dashboard anpassen" onClick={() => setOpen(true)}>Anpassen<Pencil className="size-4.5" aria-hidden /></button></div>
      <div className="space-y-3">{ids.map((id) => { const key = id.slice(2); return <div key={id} className="empty:hidden">{id[0] === "k" ? EXTRAS[key].node(all) : id[0] === "g" ? <TrendCard id={key as MarkId} day={s.day} days={s.days} go={s.go} /> : <ValueRow id={key as MarkId} {...all} />}</div>; })}</div>
      {ids.some((id) => id[0] === "w") && <p className="mt-3 text-sm text-soft">Ø ist dein Schnitt {past.length >= 21 ? "der letzten 30 Tage" : spanText(past.length)}.{runningNote(ids.flatMap((id) => (id[0] === "w" ? [id.slice(2) as MarkId] : [])), s.day.key, past.length)}</p>}
      {!ids.length && <p className="rounded-2xl bg-panel p-4 text-soft">Dein Dashboard ist leer. Tippe auf „Anpassen“ und such dir Werte und Graphen aus.</p>}
      {open && <Customize ids={ids} close={() => setOpen(false)} save={change} />}
    </section>
  );
}

function Customize({ ids, close, save }: { ids: string[]; close: () => void; save: (ids: string[]) => void }) {
  const [list, setList] = useState(ids), [tab, setTab] = useState<Group | "auswahl">("schlaf"), flip = (id: string) => { feel("auswahl"); setList(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]); };
  const chip = (id: string, text: string) => { const on = list.includes(id); return <button type="button" aria-pressed={on} aria-label={`${titleOf(id)}: ${text}`} className={`min-h-11 rounded-xl px-3.5 text-sm font-medium ${on ? "bg-ink text-ground" : "bg-raised"}`} onClick={() => flip(id)}>{text}</button>; };
  return (
    <Drawer title="Dashboard anpassen" close={close}
      top={<div className="-mx-4 mt-1 flex gap-6 overflow-x-auto border-b border-line px-4 [scrollbar-width:none]">{([...GROUP_NAMES, ["auswahl", `Reihenfolge (${list.length})`]] as [typeof tab, string][]).map(([id, name]) => <button key={id} type="button" aria-pressed={id === tab} className={`min-h-11 shrink-0 border-b-2 text-sm caps whitespace-nowrap ${id === tab ? "border-ink" : "border-transparent text-soft"}`} onClick={() => setTab(id)}>{name}</button>)}</div>}
      foot={<button type="button" className={`${button} min-h-14 w-full rounded-full border border-ink bg-ground/40`} onClick={() => { save(list); feel("erfolg"); close(); }}>Dashboard speichern</button>}>
      {tab === "auswahl" ? list.length ? <><p className="pt-3 pb-1 text-sm text-soft">Zeile gedrückt halten und an die richtige Stelle ziehen.</p>
        <Reorder ids={list} name={titleOf} change={setList}>{(id) => <><span className="min-w-0 flex-1 py-2"><span className="block leading-snug font-medium">{titleOf(id)}</span><span className="text-sm text-soft">{{ w: "Wert", g: "Graph", k: "Karte" }[id[0]]}</span></span>
          <button type="button" className="grid size-11 shrink-0 place-items-center rounded-xl text-warm" aria-label={`${titleOf(id)} entfernen`} onClick={() => flip(id)}><Minus className="size-5" strokeWidth={3} aria-hidden /></button></>}</Reorder></> : <p className="py-6 text-soft">Noch nichts ausgewählt.</p> : (
        <ul className="divide-y divide-line">
          {(GROUPS[tab] as MarkId[]).map((id) => <li key={id} className="flex min-h-15 items-center gap-2 py-2"><span className="min-w-0 flex-1 leading-snug font-medium">{titleOf(`w:${id}`)}</span>{chip(`w:${id}`, "Wert")}{chip(`g:${id}`, "Graph")}</li>)}
          {Object.entries(EXTRAS).filter(([, x]) => x.group === tab).map(([id, x]) => <li key={id} className="flex min-h-15 items-center gap-2 py-2"><span className="min-w-0 flex-1 leading-snug font-medium">{x.name}</span>{chip(`k:${id}`, "Karte")}</li>)}
        </ul>
      )}
    </Drawer>
  );
}
