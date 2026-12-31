import { useCallback, useEffect, useId, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { clock } from "../lib/format";
import type { Line } from "../lib/geo";

/** Breite des Rahmens, damit Schrift und Linien nicht verzerrt werden. */
export function useWidth() {
  const [width, setWidth] = useState(0);
  const ref = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    setWidth(el.clientWidth);
    const o = new ResizeObserver(() => setWidth(el.clientWidth));
    o.observe(el);
    return () => o.disconnect();
  }, []);
  return [ref, width] as const;
}

/** Breite und Höhe, für alles, was den Platz einer Kachel ausfüllt. */
export function useSize() {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const ref = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const read = () => setSize({ width: el.clientWidth, height: el.clientHeight }), o = new ResizeObserver(read);
    read();
    o.observe(el);
    return () => o.disconnect();
  }, []);
  return [ref, size] as const;
}

/**
 * Der gewählte Messpunkt. Nach einem Fingertipp bleibt er stehen, bis woanders getippt oder gerollt wird, mit der Maus nur unter dem Zeiger.
 * Die Pfeiltasten gehen Punkt für Punkt weiter.
 */
export function usePick(count: number, left: number, plot: number, /** Sucht den Punkt nach Lage statt nur nach der Breite. */ find?: (x: number, y: number) => number) {
  const [chosen, set] = useState<number | null>(null), [svg, setSvg] = useState<SVGSVGElement | null>(null), at = chosen !== null && chosen < count ? chosen : null, held = at !== null;
  useEffect(() => {
    if (!held) return;
    const elsewhere = (e: globalThis.PointerEvent) => { if (!svg?.contains(e.target as Node)) set(null); };
    addEventListener("pointerdown", elsewhere);
    return () => removeEventListener("pointerdown", elsewhere);
  }, [held, svg]);
  const move = (e: PointerEvent) => { const box = e.currentTarget.getBoundingClientRect(); set(find ? find(e.clientX - box.left, e.clientY - box.top) : Math.max(0, Math.min(count - 1, Math.floor(((e.clientX - box.left - left) / plot) * count)))); };
  const keys = (e: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (e.key === "Escape") set(null);
    if (!step) return;
    e.preventDefault();
    set(Math.max(0, Math.min(count - 1, (at ?? (step > 0 ? -1 : count)) + step)));
  };
  return [at, { ref: setSvg, "data-pick": true, tabIndex: 0, className: "block touch-pan-y select-none", onPointerDown: move, onPointerMove: move, onPointerCancel: () => set(null), onPointerLeave: (e: PointerEvent) => { if (e.pointerType === "mouse") set(null); }, onBlur: () => set(null), onKeyDown: keys }] as const;
}

export function niceTicks(min: number, max: number, parts = 3) {
  const raw = (max - min) / parts || 1, p = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 5, 10].map((k) => k * p).find((s) => s >= raw)!;
  const out: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) out.push(v);
  return out;
}

export const RIGHT = 44, TOP = 8, BOTTOM = 20;
type Common = { height?: number; label: string; format: (v: number) => string; /** Kurzform für die Achse, sonst `format` ohne Einheit. */ axis?: (v: number) => string; idle: ReactNode };
const short = (format: (v: number) => string) => (v: number) => format(v).replace(/ .*/, "");
/** Für Vorleseprogramme: Das Bild selbst sagt ihnen nichts. */
const summary = (label: string, values: number[], format: (v: number) => string) => (values.length ? `${label}. Niedrigster Wert ${format(values.reduce((a, b) => Math.min(a, b)))}, höchster ${format(values.reduce((a, b) => Math.max(a, b)))}, im Schnitt ${format(values.reduce((a, b) => a + b, 0) / values.length)}.` : label);
/** Die Werte in Worten. Zu sehen erst, wenn man mit der Tastatur hinkommt, sonst nur für Vorleseprogramme. */
export function Table({ rows }: { rows: { key: string; label: string; text: string }[] }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="mt-1 text-sm text-soft not-focus-within:sr-only" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="inline-flex min-h-11 cursor-pointer items-center underline underline-offset-4">Werte als Tabelle</summary>
      {open && <table className="w-full tabular-nums"><tbody>{rows.map((r) => <tr key={r.key} className="border-t border-line"><th scope="row" className="py-1.5 text-left font-normal">{r.label}</th><td className="text-right text-ink">{r.text}</td></tr>)}</tbody></table>}
    </details>
  );
}
export const Readout = ({ children }: { children: ReactNode }) => <p className="mb-1 min-h-6 text-sm text-soft tabular-nums" aria-live="polite">{children}</p>;

/** Der auslaufende Verlauf unter jeder Linie, überall gleich. */
export const Fade = ({ id, from, to }: { id: string; from: number; to: number }) => <linearGradient id={id} gradientUnits="userSpaceOnUse" x1={0} x2={0} y1={from} y2={to}><stop offset="0" stopColor="var(--color-curve)" stopOpacity={0.2} /><stop offset="1" stopColor="var(--color-curve)" stopOpacity={0} /></linearGradient>;

export type Point = { label: string; y: number | null };
/** Verlaufslinie. `marks` hebt Zeiträume hervor, `ticks` beschriftet die Zeitachse. */
export function LineChart({ points, color, height = 170, label, format, axis = short(format), idle, ticks, marks = [], dots = false, low, high, usual, scale, bridge, table = points, band }: Common & {
  points: Point[]; /** Normale Spanne, waagrecht hinterlegt. */ band?: readonly [number, number] | null; color: string; ticks: { at: number; text: string }[]; marks?: { from: number; to: number }[]; dots?: boolean; low?: number; high?: number; usual?: number; /** Farbe nach Höhe des Werts, von unten nach oben. */ scale?: [number, string][]; /** So viele fehlende Messungen überbrückt die Linie, längere Lücken sind gestrichelt. */ bridge?: number; /** Zeilen der Tabelle, wenn die Kurve dafür zu fein ist. */ table?: Point[];
}) {
  const [ref, width] = useWidth(), id = useId(), plot = Math.max(1, width - RIGHT), [at, touch] = usePick(points.length, 0, plot);
  const ys = points.flatMap((p) => p.y ?? []);
  if (!ys.length) return null;
  const lowest = ys.reduce((a, b) => Math.min(a, b), usual ?? Infinity), highest = ys.reduce((a, b) => Math.max(a, b), usual ?? -Infinity), pad = Math.max((highest - lowest) * 0.1, 0.5);
  const min = low ?? lowest - pad, max = high ?? highest + pad;
  const h = height - TOP - BOTTOM, slot = plot / points.length;
  const x = (i: number) => (i + 0.5) * slot, y = (v: number) => TOP + h - ((v - min) / (max - min)) * h;
  let d = "", holes = "", area = "", first = -1, last = -1;
  const close = () => { if (last > first) area += `V${TOP + h}H${x(first).toFixed(1)}Z`; };
  points.forEach((p, i) => {
    if (p.y === null) return;
    const here = `${x(i).toFixed(1)} ${y(p.y).toFixed(1)}`, joined = last >= 0 && i - last - 1 <= (bridge ?? 0);
    // `h0` macht auch eine einzelne Messung als Punkt sichtbar.
    if (!joined) { close(); first = i; }
    area += joined ? `L${here}` : `M${here}`;
    d += joined ? `L${here}` : `M${here}h0`;
    if (last >= 0 && !joined && bridge !== undefined) holes += `M${x(last).toFixed(1)} ${y(points[last].y!).toFixed(1)}L${here}`;
    last = i;
  });
  close();
  const chosen = at === null ? null : points[at];
  return (
    <div>
      <Readout>{chosen ? <><b className="font-semibold text-ink">{chosen.y === null ? "keine Messung" : format(chosen.y)}</b> {chosen.label}</> : idle}</Readout>
      <div ref={ref}>
        {width > 0 && (
          <svg width={width} height={height} role="img" aria-label={summary(label, ys, format)} {...touch}>
            <defs><Fade id={`${id}-f`} from={y(highest)} to={TOP + h} />{scale && <linearGradient id={id} gradientUnits="userSpaceOnUse" x1={0} x2={0} y1={y(min)} y2={y(max)}>{scale.map(([v, c], i) => <stop key={i} offset={(v - min) / (max - min)} stopColor={c} />)}</linearGradient>}</defs>
            {band && <rect x={0} width={plot} y={y(Math.min(max, band[1]))} height={Math.max(0, y(Math.max(min, band[0])) - y(Math.min(max, band[1])))} fill="var(--color-raised)" />}
            {marks.map((m) => <rect key={m.from} x={m.from * slot} width={Math.max(2, (m.to - m.from) * slot)} y={TOP} height={h} fill="var(--color-raised)" rx={3} />)}
            {niceTicks(min, max).map((v) => <g key={v}><line x1={0} x2={plot} y1={y(v)} y2={y(v)} stroke="var(--color-line)" /><text x={width} y={y(v) + 4} textAnchor="end" className="fill-soft text-sm tabular-nums">{axis(v)}</text></g>)}
            {usual !== undefined && <line x1={0} x2={plot} y1={y(usual)} y2={y(usual)} stroke="var(--color-soft)" strokeWidth={1.5} strokeDasharray="6 4" />}
            {ticks.map((t) => <text key={t.at} x={x(t.at) < 20 ? 0 : Math.min(plot, x(t.at))} y={height - 4} textAnchor={x(t.at) < 20 ? "start" : x(t.at) > plot - 20 ? "end" : "middle"} className="fill-soft text-sm tabular-nums">{t.text}</text>)}
            <path d={area} fill={`url(#${id}-f)`} />
            {holes && <path d={holes} fill="none" stroke={scale ? `url(#${id})` : color} strokeWidth={1.5} strokeDasharray="3 5" opacity={0.6} />}
            <path d={d} fill="none" stroke={scale ? `url(#${id})` : color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            {dots && ys.length <= 14 && points.map((p, i) => p.y !== null && <circle key={i} cx={x(i)} cy={y(p.y)} r={4} fill={color} stroke="var(--color-ground)" strokeWidth={2} />)}
            {at !== null && <line x1={x(at)} x2={x(at)} y1={TOP} y2={TOP + h} stroke="var(--color-soft)" />}
            {at !== null && chosen?.y != null && <circle cx={x(at)} cy={y(chosen.y)} r={5} fill={color} stroke="var(--color-ground)" strokeWidth={2} />}
          </svg>
        )}
      </div>
      <Table rows={table.flatMap((p, i) => (p.y === null ? [] : [{ key: String(i), label: p.label, text: format(p.y) }])).reverse()} />
    </div>
  );
}

export type Bar = { key: string; tick: string; label: string; y: number | null; color: string };
export function BarChart({ bars, max, height = 170, label, format, axis = short(format), idle, goal, ticks }: Common & { bars: Bar[]; max: number; goal?: { value: number; name: string }; ticks: number[] }) {
  const [ref, width] = useWidth(), plot = Math.max(1, width - RIGHT), [at, touch] = usePick(bars.length, 0, plot);
  const h = height - TOP - BOTTOM, slot = plot / bars.length, w = Math.min(24, Math.max(2, slot - 2));
  const y = (v: number) => TOP + h - (Math.min(v, max) / max) * h, every = Math.ceil(bars.length / 7), chosen = at === null ? null : bars[at];
  return (
    <div>
      <Readout>{chosen ? <><b className="font-semibold text-ink">{chosen.y === null ? "keine Messung" : format(chosen.y)}</b> {chosen.label}</> : idle}</Readout>
      <div ref={ref}>
        {width > 0 && (
          <svg width={width} height={height} role="img" aria-label={summary(label, bars.flatMap((b) => b.y ?? []), format)} {...touch}>
            {ticks.map((v) => <g key={v}><line x1={0} x2={plot} y1={y(v)} y2={y(v)} stroke="var(--color-line)" /><text x={width} y={y(v) + 4} textAnchor="end" className="fill-soft text-sm tabular-nums">{axis(v)}</text></g>)}
            {bars.map((b, i) => {
              const left = i * slot + (slot - w) / 2, r = Math.min(4, w / 2), top = b.y === null ? 0 : Math.min(y(b.y), TOP + h - r);
              return (
                <g key={b.key}>
                  {b.y !== null && b.y > 0 && <path d={`M${left} ${TOP + h}V${top + r}a${r} ${r} 0 0 1 ${r} ${-r}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}V${TOP + h}Z`} fill={b.color} opacity={at === null || at === i ? 1 : 0.5} />}
                  {(bars.length - 1 - i) % every === 0 && <text x={i * slot + slot / 2} y={height - 4} textAnchor="middle" className="fill-soft text-sm">{b.tick}</text>}
                </g>
              );
            })}
            {goal && <line x1={0} x2={plot} y1={y(goal.value)} y2={y(goal.value)} stroke="var(--color-soft)" strokeWidth={1.5} strokeDasharray="6 4" />}
          </svg>
        )}
      </div>
      <Table rows={[...bars].reverse().map((b) => ({ key: b.key, label: b.label, text: b.y === null ? "–" : format(b.y) }))} />
    </div>
  );
}

/** Verlauf seit dem Start, für die laufende Aufzeichnung. */
export function LiveChart({ points, from, to, color, steps, label, unit, least }: { points: Signal; from: number; to: number; color: string; steps?: [number, string][]; label: string; unit: string; /** So viel zeigt die Achse mindestens. */ least: number }) {
  const [ref, { width, height }] = useSize(), id = useId(), top = 8, h = height - top - 22, plot = Math.max(1, width - 40), span = Math.max(120, to - from), slot = Math.max(5, span / 120);
  // Je Abschnitt ein Mittel, damit auch lange Aktivitäten ruhig aussehen.
  const sums = new Map<number, [number, number]>();
  for (const [t, v] of points) { const i = Math.floor((t - from) / slot), s = sums.get(i) ?? [0, 0]; sums.set(i, [s[0] + v, s[1] + 1]); }
  const list = [...sums].sort((a, b) => a[0] - b[0]).map(([i, [s, n]]) => [i, s / n] as const), ys = list.map((p) => p[1]), lowest = Math.min(...ys), highest = Math.max(...ys), middle = (lowest + highest) / 2;
  const min = Math.max(0, Math.min(lowest, middle - least / 2)), max = Math.max(highest, min + least), x = (i: number) => (((i + 0.5) * slot) / span) * plot, y = (v: number) => top + h - ((v - min) / (max - min)) * h;
  const d = list.map(([i, v], k) => `${k && (i - list[k - 1][0]) * slot <= Math.max(30, slot * 1.5) ? "L" : "M"}${Math.min(plot, x(i)).toFixed(1)} ${y(v).toFixed(1)}${k ? "" : "h0"}`).join("");
  return (
    <div ref={ref} className="relative min-h-0 flex-1">
      {width > 0 && height > 40 && (list.length < 2 ? <p className="absolute inset-0 grid place-content-center text-center text-sm text-soft">Der Verlauf erscheint nach ein paar Messungen.</p> : (
        <svg className="absolute inset-0" width={width} height={height} role="img" aria-label={`${label}, von ${Math.round(lowest)} bis ${Math.round(highest)} ${unit}`}>
          {steps && <defs><linearGradient id={id} gradientUnits="userSpaceOnUse" x1={0} x2={0} y1={y(min)} y2={y(max)}>{steps.map(([v, c], i) => <stop key={i} offset={Math.max(0, Math.min(1, (v - min) / (max - min)))} stopColor={c} />)}</linearGradient></defs>}
          {[min, max].map((v) => <g key={v}><line x1={0} x2={plot} y1={y(v)} y2={y(v)} stroke="var(--color-line)" /><text x={width} y={y(v) + 4} textAnchor="end" className="fill-soft text-sm tabular-nums">{Math.round(v)}</text></g>)}
          <path d={d} fill="none" stroke={steps ? `url(#${id})` : color} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
          <text x={0} y={height - 4} className="fill-soft text-sm">Start</text><text x={plot} y={height - 4} textAnchor="end" className="fill-soft text-sm">Jetzt</text>
        </svg>
      ))}
    </div>
  );
}

/** Gezeichnete Strecke ohne Karte, für die laufende Aufzeichnung. */
export function Route({ lines, width, height, live = false }: { lines: Line[]; width: number; height: number; /** Unterwegs füllt sie die Kachel aus. */ live?: boolean }) {
  const path = lines.map((l) => l.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join("")).join("");
  const first = lines[0]?.[0], last = lines.at(-1)?.at(-1);
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className={live ? "absolute inset-0 size-full" : "block w-full rounded-xl bg-panel"} role="img" aria-label="Gezeichnete Strecke, Norden ist oben">
      {lines.slice(1).map((l, i) => { const a = lines[i].at(-1)!; return <line key={i} x1={a.x} y1={a.y} x2={l[0].x} y2={l[0].y} stroke="var(--color-field)" strokeWidth={2} strokeDasharray="3 6" />; })}
      <path d={path} fill="none" stroke="var(--color-strain)" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" />
      {first && <circle cx={first.x} cy={first.y} r={6} fill="var(--color-ground)" stroke="var(--color-ink)" strokeWidth={3} />}
      {last && <circle cx={last.x} cy={last.y} r={live ? 8 : 6} fill="var(--color-ink)" stroke="var(--color-panel)" strokeWidth={3} />}
    </svg>
  );
}

export type Signal = [time: number, value: number][];
export const zoneColor = (z: number) => `var(--color-zone${z})`;
/** Farbstufen mit harten Kanten an den Zonengrenzen. */
export const zoneSteps = (bounds: number[]): [number, string][] => bounds.flatMap((b, i): [number, string][] => [[b, zoneColor(i)], [b, zoneColor(i + 1)]]);
/** Puls von 30 bis 110 und höher, damit Tage vergleichbar bleiben. */
export const pulseScale = (points: Signal) => { const top = points.reduce((m, [, v]) => Math.max(m, v), 0); return top > 148 ? [40, 80, 120, 160, 200] : top > 108 ? [30, 60, 90, 120, 150] : [30, 50, 70, 90, 110]; };

/** Skala, die den Bereich der Werte ausfüllt, in Schritten von 25. */
export const fitScale = (points: Signal) => { const v = points.map((p) => p[1]), low = Math.floor(v.reduce((a, b) => Math.min(a, b), 200) / 25) * 25; return Array.from({ length: Math.max(1, Math.ceil(v.reduce((a, b) => Math.max(a, b), 0) / 25) - low / 25) + 1 }, (_, i) => low + i * 25); };

/**
 * Große Messkurve über einen Zeitraum. `edges` sind gestrichelte Zeitpunkte, zwischen `solid` ist die Kurve kräftig und gefüllt.
 * `chosen` hebt einen Teil hervor, `spans` hinterlegt Zeiten, `band` einen Wertebereich.
 */
export function SignalChart({ from, to, points, scale, color, label, idle, format, edges, solid, spans = [], band, chosen, hoursAt, steps: colors, span = 1, asleep, flat = false }: {
    flat?: boolean; /** Schlafzeit: hinterlegt, mit Mond darüber. Die Achse bekommt dann Linien und Uhrzeiten. */ asleep?: [number, number];
  from: number; to: number; points: Signal; scale?: number[]; color: string; label: string; idle: ReactNode; format: (v: number) => string;
  edges: { time: number; text?: string }[]; solid?: [number, number]; spans?: { start: number; end: number; color: string }[]; band?: readonly [number, number]; chosen?: { color: string; match: (time: number, value: number) => boolean }; hoursAt?: number[]; /** Farbe der Kurve nach Höhe des Werts. */ steps?: [number, string][]; /** So viel zeigt die Achse mindestens, damit kleines Rauschen klein aussieht. */ span?: number;
}) {
  const [ref, width] = useWidth(), id = useId(), height = flat ? 230 : asleep ? 280 : 290, top = asleep ? 34 : 8, h = height - top - 28, left = 34, plot = Math.max(1, width - left - (asleep ? 5 : 0)), count = Math.max(1, Math.round((to - from) / 60)), [at, touch] = usePick(count, left, plot);
  const values = points.map((p) => p[1]), least = values.reduce((a, b) => Math.min(a, b), Infinity), most = values.reduce((a, b) => Math.max(a, b), -Infinity), pad = Math.max((most - least) * 0.12, (span - most + least) / 2);
  const [min, max] = scale ? [scale[0], scale.at(-1)!] : [least - pad, most + pad], ticks = scale ?? niceTicks(min, max);
  const x = (t: number) => left + ((t - from) / (to - from)) * plot, y = (v: number) => top + h - ((Math.max(min, Math.min(max, v)) - min) / (max - min)) * h;
  // Manche Werte misst der Strap jede Minute, andere seltener. Erst eine deutlich größere Pause ist eine Lücke.
  const steps = points.slice(1).map((p, i) => p[0] - points[i][0]).sort((a, b) => a - b), gap = Math.max(150, (steps[Math.floor(steps.length / 2)] ?? 60) * 3);
  const line = (match: (t: number, v: number) => boolean, area = false) => {
    let d = "", first = 0, last: number | null = null, before = -Infinity;
    const close = () => { if (area && last !== null) d += `L${last.toFixed(1)} ${top + h}L${first.toFixed(1)} ${top + h}Z`; last = null; };
    for (const [t, v] of points) {
      if (!match(t, v)) { close(); continue; }
      if (t - before > gap) close();
      const px = x(t);
      if (last === null) first = px;
      // `h0` macht auch eine einzelne Messung als Punkt sichtbar.
      d += last === null ? `M${px.toFixed(1)} ${y(v).toFixed(1)}h0` : `L${px.toFixed(1)} ${y(v).toFixed(1)}`;
      last = px; before = t;
    }
    close();
    return d;
  };
  const [a, b] = solid ?? [from, to], time = at === null ? null : from + at * 60;
  const near = time === null ? null : points.reduce<Signal[number] | null>((best, p) => (Math.abs(p[0] - time) <= gap / 2 && (!best || Math.abs(p[0] - time) < Math.abs(best[0] - time)) ? p : best), null);
  return (
    <div>
      <Readout>{time === null ? idle : <><b className="font-semibold text-ink">{near ? format(near[1]) : "keine Messung"}</b> {clock(near?.[0] ?? time)}</>}</Readout>
      <div ref={ref}>
        {width > 0 && (
          <svg width={width} height={height} role="img" aria-label={summary(label, values, format)} {...touch}>
            <defs><Fade id={id} from={y(most)} to={top + h} />
              {colors && <linearGradient id={`${id}-s`} gradientUnits="userSpaceOnUse" x1={0} x2={0} y1={top + h} y2={top}>{colors.map(([v, c], i) => <stop key={i} offset={Math.max(0, Math.min(1, (v - min) / (max - min)))} stopColor={c} />)}</linearGradient>}</defs>
            {asleep && <>
              {ticks.map((t) => <line key={t} x1={left} x2={width} y1={y(t)} y2={y(t)} stroke="var(--color-line)" />)}
              <rect x={x(asleep[0])} width={x(asleep[1]) - x(asleep[0])} y={top} height={h} fill={color} opacity={0.07} /><line x1={x(asleep[0])} x2={x(asleep[1])} y1={top} y2={top} stroke={color} strokeWidth={2} />
              <path transform={`translate(${(x(asleep[0]) + x(asleep[1])) / 2 - 9} 6)`} d="M18 11.2A8.5 8.5 0 1 1 7.6 1a7 7 0 0 0 10.4 10.2z" fill="#fff" />
              <text x={left} y={height - 5} className="fill-soft text-sm tabular-nums">{clock(from)}</text>
              {Array.from({ length: Math.ceil((to - from) / 3600) }, (_, i) => (Math.ceil(from / 3600) + i) * 3600).filter((t) => t < to && new Date(t * 1000).getHours() % 3 === 0 && x(t) > left + 60 && x(t) < width - 62).map((t) => <g key={t}><line x1={x(t)} x2={x(t)} y1={top} y2={top + h} stroke="var(--color-line)" /><text x={x(t)} y={height - 5} textAnchor="middle" className="fill-soft text-sm tabular-nums">{clock(t)}</text></g>)}
            </>}
            {ticks.map((t) => <text key={t} x={26} y={y(t) + 5} textAnchor="end" className="figure fill-soft text-sm">{t.toLocaleString("de-DE", asleep && { minimumFractionDigits: 1 })}</text>)}
            {spans.map((s) => <rect key={s.start} x={x(s.start)} width={Math.max(1.5, x(s.end) - x(s.start))} y={top} height={h} fill={s.color} opacity={0.16} />)}
            {band && <rect x={left} width={plot} y={y(band[1])} height={Math.max(0, y(band[0]) - y(band[1]))} fill={chosen?.color ?? color} opacity={0.16} />}
            <path d={line((t) => t >= a && t <= b, true)} fill={`url(#${id})`} />
            <g fill="none" stroke={colors ? `url(#${id}-s)` : color} strokeWidth={1.5} strokeLinejoin="round"><path d={line((t) => t <= a)} opacity={0.4} /><path d={line((t) => t >= b)} opacity={0.4} /><path d={line((t) => t >= a && t <= b)} opacity={chosen ? 0.45 : 1} /></g>
            {chosen && <path d={line(chosen.match)} fill="none" stroke={chosen.color} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />}
            {edges.map(({ time: t, text }, i) => <g key={t}><line x1={x(t)} x2={x(t)} y1={top} y2={top + h} stroke="#fff" strokeOpacity={0.8} strokeWidth={1.5} strokeDasharray="5 4" /><circle cx={x(t)} cy={top + h} r={4} fill="#fff" />{text && <text x={x(t) + (i || asleep ? 4 : -4)} y={height - 4} textAnchor={i || asleep ? "end" : "start"} className="figure fill-ink text-base">{text}</text>}</g>)}
            {hoursAt?.map((t, i) => (plot > 260 || i % 2 === 0) && <text key={t} x={x(t)} y={height - 4} textAnchor={i === 0 ? "start" : i === hoursAt.length - 1 ? "end" : "middle"} className="figure fill-soft text-sm">{i === hoursAt.length - 1 ? "24:00" : clock(t)}</text>)}
            {time !== null && <line x1={x(near?.[0] ?? time)} x2={x(near?.[0] ?? time)} y1={top} y2={top + h} stroke="var(--color-soft)" />}
            {near && <circle cx={x(near[0])} cy={y(near[1])} r={5} fill={color} stroke="var(--color-ground)" strokeWidth={2} />}
          </svg>
        )}
      </div>
    </div>
  );
}
