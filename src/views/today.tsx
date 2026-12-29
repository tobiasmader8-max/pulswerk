import { ChevronRight } from "lucide-react";
import { clock, hours, num, timer } from "../lib/format";
import { bandOf, strainTarget, type Day } from "../lib/metrics";
import type { DayKey } from "../lib/model";
import { sportOf } from "../lib/sports";
import { BAND_COLOR, List, Ring, Row, Section, SportIcon } from "../ui/parts";
import { average } from "../ui/trend";
import { shiftDay } from "../lib/model";

function advice(d: Day, today: boolean): string {
  const r = d.recovery;
  if (!d.sleep) return today ? "Für die letzte Nacht liegen noch keine Schlafdaten vor." : "Für diese Nacht liegen keine Schlafdaten vor.";
  if (!r || r.score === null) return r && r.nights < 7 ? `Pulswerk lernt noch, was für dich üblich ist: ${r.nights} von 7 Nächten.` : "In dieser Nacht fehlten HRV oder Puls für einen Erholungswert.";
  const [lo, hi] = strainTarget(r.score), strain = d.strain ?? 0;
  const worst = [...r.contributors].filter((c) => c.score < 55).sort((a, b) => a.score - b.score)[0];
  const why = worst ? { hrv: "Deine HRV liegt unter dem Üblichen.", rhr: "Dein Ruhepuls liegt über dem Üblichen.", sleep: "Du hast kurz oder unruhig geschlafen.", balance: "Dir fehlt seit Tagen Schlaf.", temperature: "Deine Hauttemperatur weicht vom Üblichen ab.", breath: "Deine Atmung weicht vom Üblichen ab.", load: "Der Vortag war ungewöhnlich hart.", spo2: "Dein Sauerstoffwert lag unter dem Üblichen." }[worst.factor] : "Deine Nachtwerte liegen im üblichen Bereich oder darüber.";
  if (!today) return why;
  const plan = strain > hi ? `Du hast deinen Bereich von ${lo} bis ${hi} schon überschritten. Lass es ruhiger angehen.` : strain >= lo ? `Mit ${num(strain, 1)} bist du in deinem Bereich von ${lo} bis ${hi}.` : `Für heute passt eine Belastung von ${lo} bis ${hi}.`;
  return `${why} ${plan}`;
}

export function Today({ day, days, today, go }: { day: Day; days: Map<DayKey, Day>; today: boolean; go: (to: string) => void }) {
  const r = day.recovery?.score ?? null, color = r === null ? "var(--color-field)" : BAND_COLOR[bandOf(r)];
  const target = r === null ? undefined : strainTarget(r), s = day.sleep;
  const week = Array.from({ length: 7 }, (_, i) => days.get(shiftDay(day.key, -1 - i)));
  const usual = (pick: (d: Day) => number | null | undefined, format: (v: number) => string) => { const v = average(week.map((d) => d && pick(d))); return v === null ? undefined : `7-Tage-Schnitt ${format(v)}`; };
  const small = [
    ["schlaf", "Schlaf", day.sleepScore, day.sleepScore === null ? null : day.sleepScore / 100, "var(--color-sleep)", (v: number) => `${v}`, s ? `${hours(s.asleep)} h` : "keine Daten"],
    ["belastung", "Belastung", day.strain, day.strain === null ? null : day.strain / 21, "var(--color-strain)", (v: number) => num(v, 1), target ? `Ziel ${target[0]} bis ${target[1]}` : "von 21"],
  ] as const;
  return (
    <>
      <button type="button" className="mt-2 block w-full rounded-2xl pt-2" onClick={() => go("erholung")} aria-label={`Erholung ${r === null ? "ohne Wert" : `${r} Prozent`}, Einzelheiten öffnen`}>
        <Ring share={r === null ? null : r / 100} color={color} size={232} width={16} label={`Erholung ${r ?? "ohne Wert"}`}>
          <span className="figure text-7xl leading-none">{r ?? "–"}{r !== null && <span className="text-3xl text-soft">%</span>}</span>
          <span className="mt-1 font-medium text-soft">Erholung</span>
        </Ring>
      </button>
      <div className="-mt-3 grid grid-cols-2">
        {small.map(([to, name, v, share, c, f, note]) => (
          <button key={to} type="button" className="rounded-2xl py-2" onClick={() => go(to)} aria-label={`${name} ${v === null ? "ohne Wert" : f(v)}, ${note}, Einzelheiten öffnen`}>
            <Ring share={share} color={c} size={132} width={10} target={to === "belastung" && target ? [target[0] / 21, target[1] / 21] : undefined} label={name}>
              <span className="figure text-4xl leading-none">{v === null ? "–" : f(v)}</span>
            </Ring>
            <span className="-mt-2 block font-medium">{name}</span>
            <span className="block text-sm text-soft">{note}</span>
          </button>
        ))}
      </div>
      <p className="mt-5 text-lg text-pretty">{advice(day, today)}</p>

      <Section title={today ? "Dein Tag" : "Der Tag"}>
        <ul className="divide-y divide-line border-y border-line">
          {s && (
            <li><button type="button" className="flex min-h-16 w-full items-center gap-4 text-left" onClick={() => go("schlaf")}>
              <span className="figure w-14 text-lg text-sleep">{hours(s.asleep)}</span>
              <span className="flex-1"><span className="block font-medium">Schlaf</span><span className="text-sm text-soft tabular-nums">{clock(s.night.start)} bis {clock(s.night.end)}</span></span><ChevronRight className="size-5 text-soft" aria-hidden />
            </button></li>
          )}
          {day.workouts.map(({ workout: w, stats }) => (
            <li key={w.id}><button type="button" className="flex min-h-16 w-full items-center gap-4 text-left" onClick={() => go(`training/${w.id}`)}>
              <span className="figure w-14 text-lg text-strain">{stats.strain === null ? "–" : num(stats.strain, 1)}</span>
              <span className="flex-1"><span className="flex items-center gap-2 font-medium"><SportIcon sport={w.sport} className="size-4 text-soft" />{sportOf(w.sport).name}</span><span className="text-sm text-soft tabular-nums">{clock(w.start)}, {timer(stats.active)}</span></span><ChevronRight className="size-5 text-soft" aria-hidden />
            </button></li>
          ))}
          {!s && !day.workouts.length && <li className="py-4 text-soft">Noch nichts aufgezeichnet.</li>}
        </ul>
      </Section>

      <Section title="Vitalwerte">
        <List>
          <Row name="HRV" value={s?.hrv ? num(s.hrv) : "–"} unit="ms" note={usual((d) => d.sleep?.hrv, (v) => `${num(v)} ms`)} />
          <Row name="Ruhepuls" value={s?.rhr ? num(s.rhr) : "–"} unit="bpm" note={usual((d) => d.sleep?.rhr, (v) => `${num(v)} bpm`)} />
          <Row name="Atemfrequenz" value={s?.breath ? num(s.breath, 1) : "–"} unit="pro min" note={usual((d) => d.sleep?.breath, (v) => `${num(v, 1)} pro min`)} />
          <Row name="Blutsauerstoff" value={s?.spo2 ? num(s.spo2) : "–"} unit="%" note={usual((d) => d.sleep?.spo2, (v) => `${num(v)} %`)} />
          <Row name="Hauttemperatur" value={s?.temperature ? num(s.temperature, 1) : "–"} unit="°C" note={usual((d) => d.sleep?.temperature, (v) => `${num(v, 1)} °C`)} />
          <Row name="Schritte" value={day.steps === null ? "–" : num(day.steps)} note={usual((d) => d.steps, (v) => num(v))} />
        </List>
      </Section>
    </>
  );
}
