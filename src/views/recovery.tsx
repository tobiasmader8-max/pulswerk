import { InfluenceCard } from "./habits";
import { useMemo, useState } from "react";
import { clock, fine, num, span } from "../lib/format";
import { bandOf, NIGHTS_NEEDED, type Day } from "../lib/metrics";
import type { Data, DayKey, SampleKind } from "../lib/model";
import { adviceFor } from "../lib/rest";
import { smooth } from "../lib/smooth";
import { BarChart, LineChart, pulseScale, SignalChart, type Signal } from "../ui/charts";
import { BAND_COLOR, Empty, Insight } from "../ui/parts";
import { Head, Lane, Lanes, Line, Lines, NORMAL, Sheet, vitalLook, vitalShare } from "../ui/sheet";
import { average, Trend } from "../ui/trend";
import { before, METRICS, vitalsOf } from "./home";

/** Diese Werte misst der Strap die ganze Nacht, darum hat jeder eine Kurve. */
const SIGNALS = ["hrv", "rhr", "breath", "temperature", "spo2"] as const;
type SignalId = (typeof SIGNALS)[number];
const CURVE: Record<SignalId, string> = { hrv: "HRV", rhr: "Puls", breath: "Atmung", temperature: "Hauttemperatur", spo2: "Blutsauerstoff" };

/** Mindesthöhe der Achse in der Einheit des Werts. */
const SPAN: Record<SignalId, number> = { hrv: 40, rhr: 20, breath: 5, temperature: 3, spo2: 6 };

function signal(id: SignalId, data: Data, from: number, to: number): Signal {
  if (id === "rhr") return data.minutes.pulse(from, to);
  if (id === "temperature") { const out: Signal = []; for (let t = from; t <= to; t += 60) { const v = data.minutes.temperature(t); if (v !== null) out.push([t, v]); } return out; }
  const [low, high] = { hrv: [5, 200], breath: [5, 40], spo2: [80, 100] }[id];
  return data.samples.filter((s) => s.kind === (id satisfies SampleKind) && s.time >= from && s.time <= to && s.value >= low && s.value <= high).map((s): Signal[number] => [s.time, s.value]).sort((a, b) => a[0] - b[0]);
}

export function RecoveryView({ day, days, data, today, go }: { day: Day; days: Map<DayKey, Day>; data: Data; today: boolean; go: (to: string) => void }) {
  const [chosen, setChosen] = useState<SignalId>("hrv"), r = day.recovery, s = day.sleep, score = r?.score ?? null, band = score === null ? null : bandOf(score), advice = useMemo(() => (today ? adviceFor(day, days, Date.now() / 1000) : null), [today, day, days]);
  const past = before(days, day.key, 30).filter((d) => d.sleep), row = { day, past }, vitals = vitalsOf(day, days), vital = (id: SignalId) => vitals.find((v) => v.id === id)!;
  const color = (id: SignalId) => (vital(id).state ? vitalLook(vital(id))[1] : "var(--color-sleep)");
  const chart = () => {
    const { night } = s!, from = night.start - 1800, to = night.end + 1800, points = smooth(signal(chosen, data, from, to)), m = METRICS[chosen], usual = average(past.map(m.pick));
    if (points.length < 2) return <p className="grid min-h-32 place-content-center text-center text-soft">Zu dieser Nacht gibt es hier keinen Verlauf.</p>;
    return <SignalChart key={night.start} from={from} to={to} points={points} scale={chosen === "rhr" ? pulseScale(points) : undefined} span={SPAN[chosen]} color={color(chosen)} label={`${CURVE[chosen]} in der Nacht von ${clock(night.start)} bis ${clock(night.end)}`} format={(v) => `rund ${m.format(v)} ${m.unit}`}
      idle={`${CURVE[chosen]} in der Nacht${usual === null ? "" : `, ${chosen === "rhr" ? "Ruhepuls " : ""}Ø 30 Tage ${m.format(usual)} ${m.unit}`}`} solid={[night.start, night.end]} edges={[{ time: night.start, text: clock(night.start) }, { time: night.end, text: clock(night.end) }]} />;
  };
  return (
    <>
      <Head title={today ? "Erholung heute" : "Erholung an diesem Tag"} day={day} today={today} />
      {!s || !r ? <div className="mt-4"><Empty>Für diese Nacht liegen keine Schlafdaten vor. Ohne sie gibt es keinen Erholungswert.</Empty></div> : (
        <Sheet title="Erholung" value={score} usual={average(past.map((d) => d.recovery?.score))} format={(v) => `${num(v)}%`} good={1} least={1} info="Eine ganz normale Nacht ergibt rund 80. Am meisten zählen HRV, dabei auch der Schnitt der letzten sieben Nächte, dann Ruhepuls und Schlaf. Der gestrichelte Bereich ist deine normale Spanne aus den letzten 60 Tagen, dieselbe wie im Gesundheitsmonitor. Tippe auf einen Kreis, um den geglätteten Verlauf in der Nacht zu sehen. Kein medizinischer Befund.">
          <div className="mt-3">{chart()}</div>
          <Lanes name="Normale Spanne">
            {SIGNALS.map((id) => {
              const x = vital(id), m = METRICS[id], v = m.pick(day);
              return <Lane key={id} name={m.name} color={color(id)} share={vitalShare(x)} range={x.range && NORMAL} word={vitalLook(x)[0]} said={x.range ? `normal ${m.format(x.range[0])} bis ${m.format(x.range[1])}` : undefined} on={chosen === id} onClick={() => setChosen(id)}
                value={v === null ? "–" : <>{m.format(v)}<span className="ml-1 text-sm font-normal text-soft max-[350px]:sr-only">{id === "breath" ? "/min" : m.unit}</span></>} />;
            })}
          </Lanes>
          <Lines>
            <Line {...row} name="Schlafwert" mark="var(--color-sleep)" pick={(d) => d.sleepScore} format={(v) => num(v)} good={1} least={2} />
            <Line {...row} name="Schlafdauer" mark="var(--color-sleep)" pick={(d) => d.sleep?.asleep ?? null} format={span} good={1} least={5} />
            <Line {...row} name="Schlafmangel" mark="var(--color-sleep)" pick={(d) => d.shortfall} format={span} good={-1} least={5} />
            <Line {...row} name="Belastung am Vortag" mark="var(--color-strain)" pick={(d) => before(days, d.key, 1)[0]?.strain ?? null} format={(v) => num(v, 1)} good={0} least={0.5} />
            {day.strapScore !== null && <Line {...row} name="Erholung laut Strap" mark="var(--color-field)" pick={(d) => d.strapScore} format={(v) => num(v)} good={1} least={2} />}
          </Lines>
        </Sheet>
      )}
      {r && score === null && <div className="mt-3"><Empty>{r.nights < NIGHTS_NEEDED ? `Die Erholung vergleicht dich mit dir selbst. Dafür braucht Pulswerk ${NIGHTS_NEEDED} Nächte mit HRV und Puls, bisher sind es ${r.nights}.` : "In dieser Nacht fehlten HRV oder Puls. Saß der Strap fest genug?"}</Empty></div>}
      {band && <Insight title={{ gut: "Gut erholt", mittel: "Teilweise erholt", niedrig: "Wenig erholt" }[band]}>{advice?.wait && band !== "niedrig" ? `${band === "gut" ? "Die Nacht war gut, d" : "D"}eine letzte Einheit wirkt aber noch nach. ${advice.easy ? "Heute" : "Vorher"} passt lockeres Training, hart wieder ${advice.wait}.` : { gut: "Dein Körper ist bereit für ein hartes Training.", mittel: "Dein Körper arbeitet normal. Ein mittleres Training passt gut.", niedrig: "Dein Körper braucht Ruhe. Halte es locker und schlaf früh." }[band]}</Insight>}

      <div className="mt-8" />
      <InfluenceCard days={days} data={data} until={day.key} go={go} />
      <Trend title="Erholung" days={days} day={day.key}>
        {(list) => {
          const avg = average(list.map((l) => l.day?.recovery?.score));
          return <BarChart label="Erholung der letzten Tage" max={100} ticks={[0, 34, 67, 100]} format={(v) => `${num(v)} %`} idle={avg === null ? "Noch keine Werte" : `Im Schnitt ${num(avg)} %`}
            bars={list.map((l) => { const y = l.day?.recovery?.score ?? null; return { ...l, y, color: y === null ? "" : BAND_COLOR[bandOf(y)] }; })} />;
        }}
      </Trend>
      <Trend title="HRV" days={days} day={day.key}>{(list) => <Vital list={list} pick={(d) => d.sleep?.hrv} unit="ms" name="HRV" />}</Trend>
      <Trend title="Ruhepuls" days={days} day={day.key}>{(list) => <Vital list={list} pick={(d) => d.sleep?.rhr} unit="bpm" name="Ruhepuls" />}</Trend>
    </>
  );
}

function Vital({ list, pick, unit, name }: { list: { tick: string; label: string; day: Day | null }[]; pick: (d: Day) => number | null | undefined; unit: string; name: string }) {
  const points = list.map((l) => ({ label: l.label, y: (l.day && pick(l.day)) ?? null })), avg = average(points.map((p) => p.y));
  if (avg === null) return <Empty>In diesem Zeitraum gibt es keine Werte.</Empty>;
  const every = Math.ceil(list.length / 7);
  return <LineChart label={`${name} der letzten Tage`} points={points} color="var(--color-gut)" dots usual={avg} format={(v) => `${fine(v)} ${unit}`} idle={`Im Schnitt ${fine(avg)} ${unit}, gestrichelt`}
    ticks={list.flatMap((l, i) => ((list.length - 1 - i) % every ? [] : [{ at: i, text: l.tick }]))} />;
}
