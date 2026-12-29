import { num, hours } from "../lib/format";
import { bandOf, NIGHTS_NEEDED, type Contributor, type Day, type Factor } from "../lib/metrics";
import type { DayKey } from "../lib/model";
import { BarChart, LineChart } from "../ui/charts";
import { BAND_COLOR, Empty, Insight, List, Ring, Row, Section } from "../ui/parts";
import { average, Trend } from "../ui/trend";

const NAME: Record<Factor, string> = { hrv: "HRV", rhr: "Ruhepuls", sleep: "Schlafqualität", balance: "Schlafmangel", temperature: "Hauttemperatur", breath: "Atemfrequenz", load: "Belastung am Vortag", spo2: "Blutsauerstoff" };
function show(c: Contributor): { value: string; unit?: string; note: string } {
  const usual = (text: string) => `Üblich ${text}`;
  switch (c.factor) {
    case "hrv": return { value: num(c.value), unit: "ms", note: usual(`${num(c.usual!)} ms`) };
    case "rhr": return { value: num(c.value), unit: "bpm", note: usual(`${num(c.usual!)} bpm`) };
    case "sleep": return { value: num(c.value), unit: "von 100", note: "Dauer und Unterbrechungen" };
    case "balance": return { value: hours(c.value), unit: "h", note: "Fehlen im Schnitt pro Nacht, letzte 14 Tage" };
    case "temperature": return { value: num(c.value, 1), unit: "°C", note: usual(`${num(c.usual!, 1)} °C`) };
    case "breath": return { value: num(c.value, 1), unit: "pro min", note: usual(`${num(c.usual!, 1)} pro min`) };
    case "load": return { value: num(c.value), note: usual(`${num(c.usual!)}, Punkte aus Puls und Dauer`) };
    case "spo2": return { value: num(c.value), unit: "%", note: usual(`${num(c.usual!)} %`) };
  }
}

export function RecoveryView({ day, days }: { day: Day; days: Map<DayKey, Day> }) {
  const r = day.recovery, score = r?.score ?? null, band = score === null ? null : bandOf(score);
  return (
    <>
      <h1 className="mt-9 mb-4 text-center text-lg caps">Erholung</h1>
      <div>
        <Ring share={score === null ? null : score / 100} color={band ? BAND_COLOR[band] : "var(--color-field)"} size={232} width={15} label={`Erholung ${score ?? "ohne Wert"} Prozent`}>
          <span className="figure text-7xl leading-none">{score ?? "–"}{score !== null && <span className="text-4xl">%</span>}</span>
        </Ring>
      </div>
      {band && <Insight title={{ gut: "Gut erholt", mittel: "Teilweise erholt", niedrig: "Wenig erholt" }[band]}>{{ gut: "Dein Körper ist bereit. Heute ist ein guter Tag für ein hartes Training.", mittel: "Dein Körper arbeitet normal. Ein mittleres Training passt gut.", niedrig: "Dein Körper braucht Ruhe. Halte es heute locker und schlaf früh." }[band]}</Insight>}
      {!r && <div className="mt-6"><Empty>Für diese Nacht liegen keine Schlafdaten vor. Ohne sie gibt es keinen Erholungswert.</Empty></div>}
      {r && score === null && <div className="mt-6"><Empty>{r.nights < NIGHTS_NEEDED ? `Die Erholung vergleicht dich mit dir selbst. Dafür braucht Pulswerk ${NIGHTS_NEEDED} Nächte mit HRV und Puls, bisher sind es ${r.nights}.` : "In dieser Nacht fehlten HRV oder Puls. Saß der Strap fest genug?"}</Empty></div>}

      {r && r.contributors.length > 0 && (
        <Section title="Was den Wert bestimmt">
          <List>
            {r.contributors.map((c) => <Row key={c.factor} name={NAME[c.factor]} {...show(c)} meter={c.score} color={BAND_COLOR[bandOf(c.score)]} />)}
          </List>
          <p className="mt-3 text-sm text-soft">Der Balken zeigt, wie günstig der Wert für dich ist. Eine ganz normale Nacht ergibt rund 80. Kein medizinischer Befund.</p>
        </Section>
      )}

      <Section title="Verlauf"><span /></Section>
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
  return <LineChart label={`${name} der letzten Tage`} points={points} color="var(--color-gut)" dots usual={avg} format={(v) => `${num(v)} ${unit}`} idle={`Im Schnitt ${num(avg)} ${unit}, gestrichelt`}
    ticks={list.flatMap((l, i) => ((list.length - 1 - i) % every ? [] : [{ at: i, text: l.tick }]))} />;
}
