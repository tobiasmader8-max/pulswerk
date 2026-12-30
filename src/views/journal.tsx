import { Check, ChevronDown, ChevronLeft, ChevronRight, Lightbulb, Plus, Search, X } from "lucide-react";
import { useMemo, useState } from "react";
import { answerOf, behavior, BEHAVIORS, FIRST, GROUPS, idsOf, MAX_NAME, napOf, NAPS, OWN, ownId, WHENS, withAnswer, withNap, type Behavior, type When } from "../lib/behaviors";
import { dayName, shortDay, span } from "../lib/format";
import { effects, HABIT_DAYS, type Effect } from "../lib/habits";
import { feel } from "../lib/haptics";
import { fill, journalOf } from "../lib/meals";
import type { Day } from "../lib/metrics";
import { dayStart, shiftDay, type Data, type DayKey, type Journal } from "../lib/model";
import { Drawer } from "../ui/drawer";
import { button, secondary, Confirm, DayMark, focusTitle, quiet } from "../ui/parts";
import { Shifts } from "./habits";

/** Vormittags geht es um den Abend davor: Ein Eintrag gilt für die Nacht danach, und die war gerade erst. */
const journalDay = (day: DayKey, today: DayKey, journal: Journal, hour: number) => (day === today && hour < 12 && !journal[shiftDay(today, -1)] ? shiftDay(today, -1) : day);
export type JournalChange = (day: DayKey, change: (tags: string[] | undefined) => string[] | null) => Promise<void>;
type Props = { from: DayKey; today: DayKey; days: Map<DayKey, Day>; data: Data; /** Gewählte Fragen, sonst die ersten acht. */ tracked?: string[]; demo: boolean; /** Die Auswahl ist offen. */ choosing: boolean; close: () => void; choose: (ids: string[]) => void; save: JournalChange; go: (to: string) => void };

export function JournalView({ from: first, today, days, data, tracked = FIRST, demo, choosing, close, choose, save, go }: Props) {
  const [day, setDay] = useState(() => journalDay(first, today, data.journal, new Date().getHours())), [failed, setFailed] = useState(false), [saved, setSaved] = useState(false);
  const tags = data.journal[day], name = dayName(day), near = name === "Heute" || name === "Gestern", end = day > shiftDay(today, -7) ? today : shiftDay(day, 3), date = new Date(dayStart(day) * 1000).toLocaleDateString("de-DE", { day: "numeric", month: "long" });
  // Was Tagwaage weiß, steht schon da. Eine eigene Antwort geht vor.
  const auto = data.meals?.[day], all = fill(tags, auto), from = (id: string) => !!auto?.length && answerOf(all, id) !== null && answerOf(auto, id) === answerOf(all, id);
  // Was an diesem Tag beantwortet wurde, bleibt sichtbar, auch wenn es nicht mehr gefragt wird.
  const asked = [...new Set([...tracked, ...idsOf(tags ?? []).filter((id) => !from(id) && !(id === "mittagsschlaf" && napOf(tags)))])].map(behavior), open = asked.filter((b) => answerOf(all, b.id) === null), extra = (auto ?? []).filter((t) => t[0] !== "!" && !asked.some((b) => b.id === t)).map(behavior);
  const put = (change: Parameters<JournalChange>[1]) => save(day, change).then(() => { setFailed(false); return true; }, () => { setFailed(true); return false; });
  // Damit bleibt der Tag auch ohne Kopplung ausgefüllt. Ein Nein nur zu Fragen, die gestellt sind.
  const finish = async () => { if (await put((old) => fill(old, auto?.filter((t) => t[0] !== "!" || tracked.includes(t.slice(1)))) ?? ["!"])) { feel("erfolg"); setSaved(true); } };
  const row = (b: Behavior) => {
    const now = answerOf(all, b.id), set = (v: boolean) => { feel("auswahl"); void put((old) => withAnswer(old, b.id, answerOf(old, b.id) === v ? null : v)); }, box = "grid size-11 shrink-0 place-items-center rounded-xl";
    return (
            <li key={b.id} className="flex min-h-17 items-center gap-2 rounded-2xl bg-panel py-3 pr-3 pl-4"><span className="min-w-0 flex-1"><span className="block font-medium text-pretty hyphens-auto">{b.question}</span>{from(b.id) && <span className="block text-sm text-soft">aus Tagwaage</span>}</span>
              <button type="button" aria-pressed={now === false} aria-label={`${b.question} Nein`} className={`${box} ${now === false ? "bg-ink text-ground" : "bg-raised"}`} onClick={() => set(false)}><X className="size-4.5" strokeWidth={3} aria-hidden /></button>
              <button type="button" aria-pressed={now === true} aria-label={`${b.question} Ja`} className={`${box} ${now === true ? "bg-curve text-ground" : "bg-raised"}`} onClick={() => set(true)}><Check className="size-4.5" strokeWidth={3} aria-hidden /></button></li>
    );
  };
  return (
    <>
      <div className="dawn pointer-events-none absolute inset-x-0 top-0 -z-1 h-140" aria-hidden />
      <h1 className="sr-only">Mein Tagebuch</h1>
      <div className="mt-3 flex items-center justify-center gap-4">
        <button type="button" className="grid size-11 place-items-center" aria-label="Ein Tag zurück" onClick={() => setDay(shiftDay(day, -1))}><ChevronLeft className="size-6" aria-hidden /></button>
        <span className="min-w-28 text-center text-sm caps" aria-live="polite">{near ? name : date}</span>
        <button type="button" className="grid size-11 place-items-center disabled:opacity-30" aria-label="Ein Tag vor" disabled={day >= today} onClick={() => setDay(shiftDay(day, 1))}><ChevronRight className="size-6" aria-hidden /></button>
      </div>
      <div className="mt-2 grid grid-cols-7 max-[350px]:-mx-3">{Array.from({ length: 7 }, (_, i) => shiftDay(end, i - 6)).map((k) => (
        <button key={k} type="button" aria-current={k === day ? "date" : undefined} className="px-[3px] max-[350px]:px-0.5" onClick={() => setDay(k)}>
          <span className={`flex flex-col items-center gap-1 rounded-full bg-ink/10 pt-2.5 pb-2 ${k === day ? "outline-2 -outline-offset-2 outline-ink" : ""}`}><span className="text-sm">{shortDay(k)}</span><span className="figure mb-0.5 text-base leading-none">{Number(k.slice(8))}</span><DayMark done={!!data.journal[k]} part={!!data.meals?.[k]?.length} size="size-5" check="size-3" /></span>
        </button>
      ))}</div>
      <h2 className="mt-7 text-xl leading-tight font-medium text-balance">Was war {near ? name.toLowerCase() : "los"} {near && "los"}, {near ? date : `am ${date}`}?</h2>
      {demo && <p className="mt-2 text-sm">Mit Beispieldaten werden Antworten nicht gespeichert.</p>}
      {WHENS.map(([when, title]) => { const rows = asked.filter((b) => b.when === when); return rows.length > 0 && (
        <section key={when} className="mt-7"><h3 className="flex items-center gap-3 text-sm caps text-ink/70 after:h-px after:flex-1 after:bg-ink/15">{title}</h3>
          <ul className="mt-3 space-y-2.5">{rows.map(row)}</ul></section>
      ); })}
      <label className="mt-7 flex min-h-17 items-center gap-3 rounded-2xl bg-panel py-3 pr-3 pl-4"><span className="min-w-0 flex-1"><span className="block font-medium">Am Tag geschlafen?</span><span className="block text-sm text-soft">Senkt deinen Bedarf für die Nacht</span></span>
        <select className="min-h-11 rounded-xl border border-field bg-ground px-3" value={napOf(tags)} onChange={(e) => { const min = Number(e.target.value); feel("auswahl"); void put((old) => withNap(old, min)); }}><option value={0}>Nein</option>{NAPS.map((m) => <option key={m} value={m}>{span(m)}</option>)}</select></label>
      {extra.length > 0 && <details className="mt-7 rounded-2xl border border-ink/15 px-4"><summary className="flex min-h-14 cursor-pointer items-center gap-3 py-3"><span className="min-w-0 flex-1"><span className="block font-medium">Noch {extra.length} aus Tagwaage</span><span className="block truncate text-sm text-soft">{extra.map((b) => b.name).join(", ")}</span></span><ChevronDown className="size-5 shrink-0" aria-hidden /></summary><ul className="space-y-2.5 pb-4">{extra.map(row)}</ul></details>}
      {!asked.length && <p className="mt-6 rounded-2xl bg-panel p-4 text-soft">Wähle oben rechts mit dem Stift aus, was du verfolgen willst.</p>}
      {open.length > 0 && tags && <button type="button" className="mt-4 min-h-11 w-full text-sm text-soft underline underline-offset-4" onClick={() => void put((old) => open.reduce((t, b) => withAnswer(t, b.id, false), old ?? ["!"]))}>{open.length === 1 ? "Offene Frage" : `Alle ${open.length} offenen`} mit Nein beantworten</button>}
      {tags && <div className="mt-1 text-center"><Confirm key={day} className={`${quiet} text-sm`} label="Eintrag löschen" question={`Deinen Eintrag vom ${date} löschen? Deine Antworten sind dann weg.`} yes="Löschen" run={() => { focusTitle(); void put(() => null); }} /></div>}
      {failed && <p role="alert" className="mt-3 text-bad">Der Eintrag ließ sich nicht speichern.</p>}
      <div className="mt-6"><button type="button" className={`${button} min-h-14 w-full rounded-full bg-ink text-ground`} onClick={() => void finish()}>Tagebuch speichern</button></div>
      {choosing && <Choose key="wahl" tracked={tracked} close={close} choose={choose} />}
      {saved && <Drawer title="Gespeichert" close={() => setSaved(false)}><Found tags={all ?? []} days={days} journal={journalOf(data)} today={today} all={() => { setSaved(false); go("einfluss"); }} /></Drawer>}
    </>
  );
}

/** Was die Einträge bisher zeigen, zuerst Eindeutiges. */
function Found({ tags, days, journal, today, all }: { tags: string[]; days: Map<DayKey, Day>; journal: Journal; today: DayKey; all: () => void }) {
  const list = useMemo(() => effects(days, journal, today), [days, journal, today]), sure = (e: Effect) => Object.values(e.sure).some(Boolean), found = list.filter(sure), waiting = idsOf(tags).filter((id) => !list.find((e) => e.id === id)?.diff), tested = list.filter((e) => e.diff && !sure(e)).length;
  return (
    <div className="mt-2">
      {found.length ? <><p className="text-soft">Das hängt bei dir eindeutig zusammen, Tage mit gegen Tage ohne:</p><ul className="mt-4 space-y-3">{found.slice(0, 4).map((e) => <li key={e.id} className="rounded-2xl bg-panel p-4"><p className="font-medium">{e.name}</p><Shifts e={e} /></li>)}</ul></> : <p className="text-soft">Noch zeigt sich kein eindeutiger Zusammenhang mit Erholung, Schlaf oder Belastung.</p>}
      <p className="mt-4 text-sm text-soft">{tested > 0 && `${tested} weitere sind geprüft, aber nicht eindeutig. `}{waiting.length > 0 && `Bei ${waiting.length} fehlen noch Tage: Es braucht je ${HABIT_DAYS} mit Ja und ${HABIT_DAYS} mit Nein. `}Pulswerk rechnet mit jedem Eintrag neu.</p>
      <button type="button" className={`${secondary} mt-4 w-full`} onClick={all}><Lightbulb className="size-4" aria-hidden />Alle Einblicke</button>
    </div>
  );
}

const plain = (t: string) => t.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
function Choose({ tracked, close, choose }: { tracked: string[]; close: () => void; choose: (ids: string[]) => void }) {
  const [ids, setIds] = useState(tracked), [extra, setExtra] = useState<Behavior[]>(() => tracked.map(behavior).filter((b) => b.group === OWN)), [text, setText] = useState(""), [group, setGroup] = useState(""), [adding, setAdding] = useState<string | null>(null), [when, setWhen] = useState<When>("tag");
  const find = plain(text.trim()), all = [...extra, ...BEHAVIORS], list = all.filter((b) => (!group || b.group === group) && (!find || plain(`${b.name} ${b.question} ${b.group}`).includes(find)));
  const add = () => { const id = ownId(adding ?? "", when), same = all.find((b) => plain(b.name) === plain(behavior(id).name)); if (!adding?.trim()) return; const b = same ?? behavior(id); if (!same) setExtra([b, ...extra]); setIds([...new Set([...ids, b.id])]); setAdding(null); setText(""); setGroup(same ? "" : OWN); feel("erfolg"); };
  return (
    <Drawer title="Was willst du verfolgen?" close={close}
      top={<><label className="mt-2 flex min-h-12 items-center gap-3 rounded-xl border border-line bg-ground/50 px-3.5"><Search className="size-5 shrink-0 text-soft" aria-hidden /><input type="search" className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-soft" placeholder="Verhalten suchen" aria-label="Verhalten suchen" value={text} onChange={(e) => { setText(e.target.value); setGroup(""); }} /></label>
        <div className="-mx-4 mt-2 flex gap-6 overflow-x-auto border-b border-line px-4 [scrollbar-width:none]">{["", ...(extra.length ? [OWN] : []), ...GROUPS].map((g) => <button key={g} type="button" aria-pressed={g === group} className={`min-h-11 shrink-0 border-b-2 text-sm caps whitespace-nowrap ${g === group ? "border-ink" : "border-transparent text-soft"}`} onClick={() => setGroup(g)}>{g || "Alle"}</button>)}</div></>}
      foot={<button type="button" className={`${button} min-h-14 w-full rounded-full border border-ink bg-ground/40`} onClick={() => { choose(ids); feel("erfolg"); close(); }}>Auswahl speichern ({ids.length})</button>}>
      {adding === null ? <button type="button" className="mt-3 flex min-h-13 w-full items-center gap-3 rounded-xl bg-raised px-4 text-left font-medium" onClick={() => setAdding(text.trim())}><Plus className="size-5 shrink-0" aria-hidden /><span className="min-w-0 truncate">{text.trim() ? `„${text.trim()}“ selbst hinzufügen` : "Eigenes hinzufügen"}</span></button> : (
        <form className="mt-3 rounded-2xl bg-panel p-4" onSubmit={(e) => { e.preventDefault(); add(); }}>
          <label className="block text-sm text-soft">Was willst du verfolgen?<input autoFocus className="mt-1.5 block min-h-12 w-full rounded-xl border border-field bg-ground px-3 text-base text-ink" maxLength={MAX_NAME} placeholder="Zum Beispiel Kakao am Abend" value={adding} onChange={(e) => setAdding(e.target.value)} /></label>
          <fieldset className="mt-3"><legend className="text-sm text-soft">Wo soll es stehen?</legend><div className="mt-1.5 flex flex-wrap gap-2">{WHENS.map(([w, name]) => <button key={w} type="button" aria-pressed={w === when} className={`min-h-11 rounded-full px-4 text-sm font-medium ${w === when ? "bg-ink text-ground" : "bg-raised"}`} onClick={() => setWhen(w)}>{w === "nacht" ? "Abend und Nacht" : name}</button>)}</div></fieldset>
          <div className="mt-4 grid grid-cols-2 gap-2"><button type="button" className={secondary} onClick={() => setAdding(null)}>Abbrechen</button><button type="submit" disabled={!adding.trim()} className={`${button} bg-ink text-ground disabled:opacity-40`}>Hinzufügen</button></div>
        </form>
      )}
      <ul className="mt-2">{list.map((b) => { const on = ids.includes(b.id); return (
        <li key={b.id}><label className="flex min-h-15 cursor-pointer items-center gap-4 py-2"><span className="min-w-0 flex-1"><span className="block leading-snug font-medium">{b.name}</span><span className="block text-sm text-soft">{b.question}</span></span>
          <input type="checkbox" className="peer sr-only" checked={on} onChange={() => setIds(on ? ids.filter((x) => x !== b.id) : [...ids, b.id])} /><span className="grid size-7 shrink-0 place-items-center rounded-lg border-2 border-ink peer-checked:border-gut peer-checked:bg-gut peer-checked:text-ground peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-strain" aria-hidden>{on && <Check className="size-4.5" strokeWidth={3.5} />}</span></label></li>
      ); })}</ul>
      {!list.length && <p className="py-6 text-center text-soft">Nichts gefunden. Füge es oben selbst hinzu.</p>}
    </Drawer>
  );
}
