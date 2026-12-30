import { CalendarDays, TrendingDown, TrendingUp } from "lucide-react";
import { useState } from "react";
import { dateShort, dayName, num } from "../lib/format";
import { shiftDay, type DayKey, type Weights } from "../lib/model";
import { latestWeight, STEADY, validKg, wayOf, weightList, weightTrend } from "../lib/weight";
import { LineChart } from "../ui/charts";
import { Card, Confirm, Empty, primary, secondary, Section, Value } from "../ui/parts";
import { Back } from "./activities";

export const signed = (v: number, digits = 1) => `${Math.abs(v) < 0.5 / 10 ** digits ? "±" : v > 0 ? "+" : "−"}${num(Math.abs(v), digits)}`;
const WORD = { aufwärts: "Aufwärts", abwärts: "Abwärts", stabil: "Stabil" };
export function WayIcon({ perWeek, className }: { perWeek: number; className: string }) {
  if (Math.abs(perWeek) < STEADY) return null;
  const Icon = perWeek > 0 ? TrendingUp : TrendingDown;
  return <Icon className={className} role="img" aria-label={WORD[wayOf(perWeek)]} />;
}

const input = "mt-1.5 block min-h-12 w-full min-w-0 appearance-none rounded-xl border border-field bg-ground px-3 text-base";
export function WeightView({ weights, today, known, demo, save, back }: { weights: Weights; today: DayKey; /** Aus dem Profil, solange es keinen Eintrag gibt. */ known: number | null; demo: boolean; /** Null löscht den Tag. */ save: (day: DayKey, kg: number | null) => Promise<void>; back: () => void }) {
  const list = weightList(weights), last = latestWeight(weights), trend = weightTrend(weights, today), [span, setSpan] = useState(30), [shown, setShown] = useState(10);
  const [text, setText] = useState(""), [day, setDay] = useState(today), [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const put = (key: DayKey, kg: number | null, done: string) => save(key, kg).then(() => { setText(""); setNote({ text: done }); }, () => setNote({ text: "Das ließ sich nicht speichern. Versuche es gleich noch einmal.", bad: true }));
  const submit = () => {
    const kg = Math.round(Number(text.trim().replace(",", ".")) * 10) / 10;
    if (!validKg(kg)) return setNote({ text: "Trag ein Gewicht zwischen 30 und 250 kg ein.", bad: true });
    if (!/^\d{4}-\d\d-\d\d$/.test(day) || day > today) return setNote({ text: "Wähle heute oder einen Tag davor.", bad: true });
    void put(day, kg, "Gespeichert.");
  };
  const age = list.length ? Math.round((Date.parse(today) - Date.parse(list[0].key)) / 86_400_000) + 1 : 0, count = span || Math.max(30, age);
  const points = Array.from({ length: count }, (_, i) => { const key = shiftDay(today, i - count + 1); return { key, label: dayName(key), y: weights[key] ?? null }; }), seen = points.flatMap((p) => p.y ?? []);
  return (
    <>
      <Back onClick={back} />
      <h1 className="mt-4 text-center caps">Gewicht</h1>
      <p className="figure mt-2 text-center text-7xl">{last ? num(last.kg, 1) : "–"}<span className="ml-1 text-2xl text-soft">{last && "kg"}</span></p>
      <p className="text-center text-soft">{last ? dayName(last.key) : "Noch nichts eingetragen"}</p>

      {last && <div className="mt-5 rounded-2xl bg-panel p-4">
        {trend === null ? <p className="text-soft">Ein Trend erscheint ab drei Einträgen über mindestens eine Woche.</p> : (
          <><p className="flex items-center justify-between gap-3"><span className="flex items-center gap-2 text-lg font-medium"><WayIcon perWeek={trend} className="size-5 text-gut" />{WORD[wayOf(trend)]}</span><span className="figure text-2xl"><Value text={`${signed(trend)} kg`} /></span></p>
            <p className="mt-1 flex justify-between gap-3 text-sm text-soft"><span>Aus den letzten vier Wochen</span><span>pro Woche</span></p></>
        )}
      </div>}

      <form className="mt-3 rounded-2xl bg-panel p-4" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <div className="grid grid-cols-[2fr_3fr] gap-3">
          <label className="block min-w-0 font-medium">Gewicht in kg<input className={input} inputMode="decimal" enterKeyHint="done" autoComplete="off" placeholder={last ? num(last.kg, 1) : known ? num(known, 1) : undefined} value={text} onChange={(e) => { setText(e.target.value); setNote(null); }} /></label>
          {/* Das iPhone setzt sein Datumsfeld anders als ein Textfeld. Darum liegt es unsichtbar über einem eigenen. */}
          <label className="block min-w-0 font-medium">Tag<span className="relative block rounded-xl focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ink"><span className={`${input} flex! items-center justify-between gap-2 font-normal`} aria-hidden><span className="truncate">{day ? dayName(day) : "Wählen"}</span><CalendarDays className="size-5 text-soft" /></span>
            <input className="absolute inset-0 size-full cursor-pointer opacity-0" type="date" max={today} value={day} onClick={(e) => { try { e.currentTarget.showPicker(); } catch { /* dann öffnet der Browser ihn selbst */ } }} onChange={(e) => { setDay(e.target.value); setNote(null); }} /></span></label>
        </div>
        <button type="submit" className={`${primary} mt-3 w-full`} disabled={!text.trim() || demo}>{weights[day] !== undefined ? "Eintrag ersetzen" : "Eintragen"}</button>
        {(note || demo) && <p role={note?.bad ? "alert" : "status"} className={`mt-3 text-sm ${note?.bad ? "text-bad" : "text-soft"}`}>{demo ? "Mit Beispieldaten wird nichts gespeichert." : note!.text}</p>}
      </form>

      {last && <Card className="mt-3">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2"><h2 className="text-sm caps">Verlauf</h2>
          <div className="flex rounded-lg bg-ground p-0.5 text-sm">{([[30, "30 Tage"], [90, "90 Tage"], [0, "Alles"]] as const).map(([n, name]) => <button key={n} type="button" aria-pressed={span === n} onClick={() => setSpan(n)} className={`min-h-11 rounded-md px-3 max-[350px]:px-2 ${span === n ? "bg-raised font-semibold" : "text-soft"}`}>{name}</button>)}</div></div>
        {seen.length ? <LineChart key={span} label="Gewicht" points={points} color="var(--color-curve)" dots bridge={count} format={(v) => `${num(v, 1)} kg`} idle={seen.length > 1 ? `${signed(seen.at(-1)! - seen[0])} kg in diesem Zeitraum` : "Ein Eintrag in diesem Zeitraum"} ticks={[0, 0.5, 1].map((s) => { const at = Math.round(s * (count - 1)); return { at, text: dateShort(points[at].key) }; })} /> : <Empty>In diesem Zeitraum gibt es keinen Eintrag.</Empty>}
      </Card>}

      {last && <Section title="Letzte Einträge"><ul className="divide-y divide-line rounded-2xl bg-panel px-4">
        {list.slice(-shown).reverse().map((x) => <li key={x.key} className="flex min-h-14 flex-wrap items-center justify-between gap-x-3"><span>{dayName(x.key)}</span><span className="figure ml-auto text-xl"><Value text={`${num(x.kg, 1)} kg`} /></span>
          {!demo && <Confirm label="Löschen" question={`${num(x.kg, 1)} kg vom ${dateShort(x.key)} löschen?`} yes="Löschen" run={() => void put(x.key, null, "Gelöscht.")} />}</li>)}
      </ul>{list.length > shown && <button type="button" className={`${secondary} mt-3 w-full`} onClick={() => setShown(shown + 30)}>Ältere zeigen</button>}</Section>}
      <p className="mt-4 text-sm text-soft">Mit dem letzten Eintrag rechnet Pulswerk auch Kalorien und Muskelbelastung. Ist Tagwaage verbunden, erscheint er dort von selbst.</p>
    </>
  );
}
