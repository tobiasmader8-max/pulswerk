import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { weekAge } from "../lib/age";
import { dateShort, num } from "../lib/format";
import type { Day } from "../lib/metrics";
import { shiftDay, type DayKey, type Profile } from "../lib/model";
import { niceTicks } from "../lib/months";
import { halo, LEFT } from "../ui/columns";
import { Readout, Table, usePick, useWidth } from "../ui/charts";
import { average } from "../ui/trend";
import { SpanHead } from "./marks";

type Kind = "alter" | "faktor";
type Point = { key: DayKey; y: number | null };
const NAMES: Record<Kind, string> = { alter: "Körperalter", faktor: "Alterungsfaktor" };
const HALF = 180;
export const factor = (p: number) => `${num(p, 1).replace("-", "−")}x`;

/** Körperalter oder Alterungsfaktor zu mehreren Tagen, der letzte ist `end`. */
export const ageSeries = (days: Map<DayKey, Day>, end: DayKey, count: number, step: number, profile: Profile, kind: Kind = "alter"): Point[] =>
  Array.from({ length: count }, (_, i) => shiftDay(end, (i - count + 1) * step)).map((key) => ({ key, y: weekAge(days, key, profile)[kind === "alter" ? "age" : "pace"] }));

const Swatch = ({ name, mixed = false }: { name: string; mixed?: boolean }) => <span className="flex items-center gap-2"><span className={`size-3 rounded-xs ${mixed ? "bg-linear-to-br from-warm via-curve to-gut" : "bg-ink"}`} aria-hidden />{name}</span>;

/** Treppenlinie des Körperalters neben dem echten Alter. `plain` ist die Karte, ohne Antippen. */
export function AgeChart({ points, real, kind = "alter", plain = false }: { points: Point[]; /** Weiße Vergleichslinie. */ real: number; kind?: Kind; plain?: boolean }) {
  const height = plain ? 300 : 400, top = 22, bottom = 30, [ref, width] = useWidth(), plot = Math.max(1, width - LEFT - 14), n = points.length, [at, touch] = usePick(n, LEFT, plot), known = points.filter((p) => p.y !== null), values = known.map((p) => p.y!), h = height - top - bottom;
  const ticks = kind === "faktor" ? [-1, 0, 1, 2, 3] : niceTicks(Math.min(real, ...values) - 2, Math.max(real, ...values) + 2), min = ticks[0], max = ticks.at(-1)!, slot = plot / n, x = (i: number) => LEFT + (i + 0.5) * slot, y = (v: number) => top + (1 - (Math.max(min, Math.min(max, v)) - min) / (max - min)) * h;
  // Jeder Wert gilt bis zum nächsten, daher Stufen.
  let path = "", open = false; points.forEach((p, i) => { if (p.y === null) { open = false; return; } path += open ? `H${x(i)}V${y(p.y)}` : `M${x(i)} ${y(p.y)}`; open = true; });
  const days = (Date.parse(points[n - 1].key) - Date.parse(points[0].key)) / 86400000, place = (key: DayKey) => LEFT + slot / 2 + ((Date.parse(key) - Date.parse(points[0].key)) / 86400000 / days) * (plot - slot);
  const marks = days > 60 ? Array.from({ length: 8 }, (_, i) => { const [a, b] = points[0].key.split("-").map(Number), d = new Date(a, b - 1 + i, 15), key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-15`; return { at: place(key), text: d.toLocaleDateString("de-DE", { month: "short" }).replace(".", "").slice(0, 3) }; }).filter((m) => m.at >= LEFT + 8 && m.at <= LEFT + plot - 4) : [0, 1, 2, 3].map((i) => { const k = Math.round((i / 3) * (n - 1)); return { at: Math.min(x(k), width - 18), text: dateShort(points[k].key) }; });
  const show = (v: number) => (kind === "alter" ? num(v, 1) : factor(v)), last = points.findLastIndex((p) => p.y !== null), older = last >= 0 && points[last].y! > real, color = older ? "var(--color-warm)" : "var(--color-gut)", chosen = at === null ? null : points[at], end = width - 16;
  const said = (p: Point) => (p.y === null ? "kein Wert" : kind === "alter" ? `${show(p.y)} Jahre` : show(p.y));
  return (
    <div>
      <p className={`mb-2 flex flex-wrap gap-x-5 gap-y-1 text-sm caps ${plain ? "" : "justify-end"}`}><Swatch mixed name={kind === "alter" ? "Dein Körperalter" : "Alterungsfaktor"} /><Swatch name={kind === "alter" ? "Echtes Alter" : "Takt der Zeit"} /></p>
      {!plain && <Readout>{chosen && <><b className="font-semibold text-ink">{said(chosen)}</b> {dateShort(chosen.key)}</>}</Readout>}
      <div ref={ref}>{width > 0 && <svg width={width} height={height} role="img" aria-label={`${NAMES[kind]} vom ${dateShort(points[0].key)} bis ${dateShort(points[n - 1].key)}, zuletzt ${last < 0 ? "ohne Wert" : said(points[last])}. ${kind === "alter" ? `Echtes Alter ${num(real)}` : "1,0x ist der Takt der Zeit"}.`} {...(plain ? {} : touch)}>
        {ticks.map((v) => <g key={v}><line x1={LEFT} x2={width} y1={y(v)} y2={y(v)} stroke="var(--color-line)" /><text x={0} y={y(v) + 4} className="fill-soft text-sm font-medium tabular-nums">{show(v)}</text></g>)}
        {marks.map((m) => <text key={m.text} x={m.at} y={height - 7} textAnchor="middle" className="fill-soft text-sm">{m.text}</text>)}
        <line x1={x(0)} x2={x(n - 1)} y1={y(real)} y2={y(real)} stroke="var(--color-ink)" strokeWidth={2.5} strokeLinecap="round" />
        <path d={path} fill="none" stroke={color} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
        {at !== null && <line x1={x(at)} x2={x(at)} y1={top} y2={top + h} stroke="var(--color-soft)" />}
        {[{ i: n - 1, v: real, tone: "var(--color-ink)", up: !older }, ...(last < 0 ? [] : [{ i: last, v: points[last].y!, tone: color, up: older }])].map((p) => <g key={p.tone}><circle cx={x(p.i)} cy={y(p.v)} r={5} fill="#1c2327" stroke={p.tone} strokeWidth={2.5} /><text x={Math.min(x(p.i), end)} y={y(p.v) + (p.up ? -13 : 24)} textAnchor="middle" fill={p.tone} className="text-base font-semibold tabular-nums" style={halo}>{show(p.v)}</text></g>)}
      </svg>}</div>
      {!plain && <Table rows={[...points].reverse().map((p) => ({ key: p.key, label: dateShort(p.key), text: said(p) }))} />}
    </div>
  );
}

/** Verlauf über einen Monat oder ein halbes Jahr, mit Schnitt und Vergleich zum Zeitraum davor. */
export function AgeTrend({ day, days, profile }: { day: Day; days: Map<DayKey, Day>; profile: Profile }) {
  const [kind, setKind] = useState<Kind>("alter"), [half, setHalf] = useState(true), [page, setPage] = useState(0), length = half ? HALF : 30, end = shiftDay(day.key, -page * length), from = shiftDay(end, 1 - length), first = days.keys().next().value!;
  const series = (to: DayKey) => (half ? ageSeries(days, to, 26, 7, profile, kind) : ageSeries(days, to, 30, 1, profile, kind)), points = series(end), before = series(shiftDay(from, -1)).flatMap((p) => p.y ?? []), known = points.flatMap((p) => p.y ?? []), mean = average(known), was = before.length >= points.length / 2 ? average(before) : null, alter = kind === "alter";
  // Der Faktor pendelt um 1 und kann null sein, dort sagt nur der Abstand etwas.
  const diff = mean === null || was === null ? null : Math.round((mean - was) * 10) / 10, share = !diff ? (alter ? "0 %" : "0,0") : alter ? `${Math.max(1, Math.round((Math.abs(diff) / was!) * 100))} %` : num(Math.abs(diff), 1);
  const way = known.length < 2 ? null : Math.round((known.at(-1)! - known[0]) * 10) / 10;
  const text = way === null ? `In diesem Zeitraum gibt es noch zu wenige Werte. ${alter ? "Dein Körperalter braucht 21 Nächte in 31 Tagen." : "Der Faktor braucht zusätzlich zwei Wochen mit Schlaf vor den letzten 30 Tagen."}`
    : Math.abs(way) < 0.3 ? `Dein ${NAMES[kind]} ist gleich geblieben.` : way < 0 ? `Dein ${NAMES[kind]} tendiert nach unten. ${alter ? "Was du für deine Gesundheit tust, zahlt sich aus." : "Du alterst langsamer als am Anfang."}` : `Dein ${NAMES[kind]} tendiert nach oben. ${alter ? "Was es anhebt, siehst du auf der Seite davor." : "Du alterst schneller als am Anfang."}`;
  return (
    <>
      <h1 className="sr-only">{NAMES[kind]}, Verlauf</h1>
      <label className="relative mt-2 flex min-h-14 items-center gap-3 rounded-2xl bg-panel px-4 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ink"><span className="min-w-0 flex-1 caps" aria-hidden>{NAMES[kind]}</span><ChevronDown className="size-5 shrink-0" aria-hidden />
        <select className="absolute inset-0 size-full cursor-pointer text-base opacity-0" aria-label="Wert wählen" value={kind} onChange={(e) => setKind(e.target.value as Kind)}>{(Object.keys(NAMES) as Kind[]).map((k) => <option key={k} value={k}>{NAMES[k]}</option>)}</select></label>
      <SpanHead name="Schnitt" value={mean === null ? null : alter ? num(mean, 1) : factor(mean)} pill={diff === null ? null : { way: Math.sign(diff), tone: !diff ? undefined : diff < 0 ? "var(--color-gut)" : "var(--color-warm)", text: `${share} ${half ? "zum Halbjahr davor" : "zum Vormonat"}` }}
        tabs={[["M", "Monat"], ["6M", "Sechs Monate"]]} pick={half ? 1 : 0} choose={(i) => { setHalf(i === 1); setPage(0); }} from={from} end={end} first={first} page={page} turn={setPage} />
      <p className="mt-5 text-base leading-snug text-pretty">{text}</p>
      {known.length > 0 && <div className="mt-6"><AgeChart key={`${kind}${end}${half}`} points={points} real={alter ? profile.age! : 1} kind={kind} /></div>}
    </>
  );
}
