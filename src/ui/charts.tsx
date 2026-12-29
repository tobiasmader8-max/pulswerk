import { useCallback, useId, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { clock } from "../lib/format";
import type { Line } from "../lib/geo";
import type { Stage, StageKind } from "../strap/history";

/** Breite des Rahmens, damit Schrift und Linien nicht verzerrt werden. */
function useWidth() {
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

function pick(e: PointerEvent, left: number, plot: number, count: number) {
  const x = e.clientX - e.currentTarget.getBoundingClientRect().left - left;
  return Math.max(0, Math.min(count - 1, Math.floor((x / plot) * count)));
}
const arrows = (count: number, at: number | null, set: (i: number | null) => void) => (e: KeyboardEvent) => {
  const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
  if (e.key === "Escape") set(null);
  if (!step) return;
  e.preventDefault();
  set(Math.max(0, Math.min(count - 1, (at ?? (step > 0 ? -1 : count)) + step)));
};

function niceTicks(min: number, max: number) {
  const raw = (max - min) / 3 || 1, p = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 5, 10].map((k) => k * p).find((s) => s >= raw)!;
  const out: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) out.push(v);
  return out;
}

const RIGHT = 44, TOP = 8, BOTTOM = 20;
type Common = { height?: number; label: string; format: (v: number) => string; idle: ReactNode };
const Readout = ({ children }: { children: ReactNode }) => <p className="mb-1 min-h-6 text-sm text-soft tabular-nums">{children}</p>;

export type Point = { label: string; y: number | null };
/** Verlaufslinie. `marks` hebt Zeiträume hervor, `ticks` beschriftet die Zeitachse. */
export function LineChart({ points, color, height = 170, label, format, idle, ticks, marks = [], dots = false, low, high, usual, scale }: Common & {
  points: Point[]; color: string; ticks: { at: number; text: string }[]; marks?: { from: number; to: number }[]; dots?: boolean; low?: number; high?: number; usual?: number; /** Farbe nach Höhe des Werts, von unten nach oben. */ scale?: [number, string][];
}) {
  const [ref, width] = useWidth(), [at, setAt] = useState<number | null>(null), id = useId();
  const ys = points.flatMap((p) => p.y ?? []);
  if (!ys.length) return null;
  const lowest = ys.reduce((a, b) => Math.min(a, b), usual ?? Infinity), highest = ys.reduce((a, b) => Math.max(a, b), usual ?? -Infinity), pad = Math.max((highest - lowest) * 0.1, 0.5);
  const min = low ?? lowest - pad, max = high ?? highest + pad;
  const plot = Math.max(1, width - RIGHT), h = height - TOP - BOTTOM, slot = plot / points.length;
  const x = (i: number) => (i + 0.5) * slot, y = (v: number) => TOP + h - ((v - min) / (max - min)) * h;
  let d = "", drawing = false;
  points.forEach((p, i) => { if (p.y === null) { drawing = false; return; } d += `${drawing ? "L" : "M"}${x(i).toFixed(1)} ${y(p.y).toFixed(1)}`; drawing = true; });
  const chosen = at === null ? null : points[at];
  return (
    <div>
      <Readout>{chosen ? <><b className="font-semibold text-ink">{chosen.y === null ? "keine Messung" : format(chosen.y)}</b> {chosen.label}</> : idle}</Readout>
      <div ref={ref}>
        {width > 0 && (
          <svg width={width} height={height} role="img" aria-label={label} tabIndex={0} className="block touch-pan-y select-none"
            onPointerDown={(e) => setAt(pick(e, 0, plot, points.length))} onPointerMove={(e) => setAt(pick(e, 0, plot, points.length))} onPointerLeave={() => setAt(null)} onBlur={() => setAt(null)} onKeyDown={arrows(points.length, at, setAt)}>
            {scale && <defs><linearGradient id={id} gradientUnits="userSpaceOnUse" x1={0} x2={0} y1={y(min)} y2={y(max)}>{scale.map(([v, c]) => <stop key={v} offset={(v - min) / (max - min)} stopColor={c} />)}</linearGradient></defs>}
            {marks.map((m) => <rect key={m.from} x={m.from * slot} width={Math.max(2, (m.to - m.from) * slot)} y={TOP} height={h} fill="var(--color-raised)" rx={3} />)}
            {niceTicks(min, max).map((v) => <g key={v}><line x1={0} x2={plot} y1={y(v)} y2={y(v)} stroke="var(--color-line)" /><text x={width} y={y(v) + 4} textAnchor="end" className="fill-soft text-xs tabular-nums">{format(v).replace(/ .*/, "")}</text></g>)}
            {usual !== undefined && <line x1={0} x2={plot} y1={y(usual)} y2={y(usual)} stroke="var(--color-soft)" strokeWidth={1.5} strokeDasharray="6 4" />}
            {ticks.map((t) => <text key={t.at} x={x(t.at) < 20 ? 0 : Math.min(plot, x(t.at))} y={height - 4} textAnchor={x(t.at) < 20 ? "start" : x(t.at) > plot - 20 ? "end" : "middle"} className="fill-soft text-xs tabular-nums">{t.text}</text>)}
            <path d={d} fill="none" stroke={scale ? `url(#${id})` : color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            {dots && points.length <= 14 && points.map((p, i) => p.y !== null && <circle key={i} cx={x(i)} cy={y(p.y)} r={4} fill={color} stroke="var(--color-ground)" strokeWidth={2} />)}
            {at !== null && <line x1={x(at)} x2={x(at)} y1={TOP} y2={TOP + h} stroke="var(--color-soft)" />}
            {at !== null && chosen?.y != null && <circle cx={x(at)} cy={y(chosen.y)} r={5} fill={color} stroke="var(--color-ground)" strokeWidth={2} />}
          </svg>
        )}
      </div>
    </div>
  );
}

export type Bar = { key: string; tick: string; label: string; y: number | null; color: string };
export function BarChart({ bars, max, height = 170, label, format, idle, goal, ticks }: Common & { bars: Bar[]; max: number; goal?: { value: number; name: string }; ticks: number[] }) {
  const [ref, width] = useWidth(), [at, setAt] = useState<number | null>(null);
  const plot = Math.max(1, width - RIGHT), h = height - TOP - BOTTOM, slot = plot / bars.length, w = Math.min(24, Math.max(2, slot - 2));
  const y = (v: number) => TOP + h - (Math.min(v, max) / max) * h, every = Math.ceil(bars.length / 7), chosen = at === null ? null : bars[at];
  return (
    <div>
      <Readout>{chosen ? <><b className="font-semibold text-ink">{chosen.y === null ? "keine Messung" : format(chosen.y)}</b> {chosen.label}</> : idle}</Readout>
      <div ref={ref}>
        {width > 0 && (
          <svg width={width} height={height} role="img" aria-label={label} tabIndex={0} className="block touch-pan-y select-none"
            onPointerDown={(e) => setAt(pick(e, 0, plot, bars.length))} onPointerMove={(e) => setAt(pick(e, 0, plot, bars.length))} onPointerLeave={() => setAt(null)} onBlur={() => setAt(null)} onKeyDown={arrows(bars.length, at, setAt)}>
            {ticks.map((v) => <g key={v}><line x1={0} x2={plot} y1={y(v)} y2={y(v)} stroke="var(--color-line)" /><text x={width} y={y(v) + 4} textAnchor="end" className="fill-soft text-xs tabular-nums">{format(v).replace(/ .*/, "")}</text></g>)}
            {bars.map((b, i) => {
              const left = i * slot + (slot - w) / 2, r = Math.min(4, w / 2), top = b.y === null ? 0 : Math.min(y(b.y), TOP + h - r);
              return (
                <g key={b.key}>
                  {b.y !== null && b.y > 0 && <path d={`M${left} ${TOP + h}V${top + r}a${r} ${r} 0 0 1 ${r} ${-r}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}V${TOP + h}Z`} fill={b.color} opacity={at === null || at === i ? 1 : 0.5} />}
                  {(bars.length - 1 - i) % every === 0 && <text x={i * slot + slot / 2} y={height - 4} textAnchor="middle" className="fill-soft text-xs">{b.tick}</text>}
                </g>
              );
            })}
            {goal && <line x1={0} x2={plot} y1={y(goal.value)} y2={y(goal.value)} stroke="var(--color-soft)" strokeWidth={1.5} strokeDasharray="6 4" />}
          </svg>
        )}
      </div>
      <details className="mt-1 text-sm text-soft">
        <summary className="inline-flex min-h-11 cursor-pointer items-center underline underline-offset-4">Werte als Tabelle</summary>
        <table className="w-full tabular-nums"><tbody>{[...bars].reverse().map((b) => <tr key={b.key} className="border-t border-line"><th scope="row" className="py-1.5 text-left font-normal">{b.label}</th><td className="text-right text-ink">{b.y === null ? "–" : format(b.y)}</td></tr>)}</tbody></table>
      </details>
    </div>
  );
}

/** Gezeichnete Strecke ohne Karte: Kartenbilder müssten von einem fremden Server kommen. */
export function Route({ lines, width, height, live = false }: { lines: Line[]; width: number; height: number; live?: boolean }) {
  const path = lines.map((l) => l.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join("")).join("");
  const first = lines[0]?.[0], last = lines.at(-1)?.at(-1);
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="block w-full rounded-xl bg-panel" role="img" aria-label="Gezeichnete Strecke, Norden ist oben">
      {lines.slice(1).map((l, i) => { const a = lines[i].at(-1)!; return <line key={i} x1={a.x} y1={a.y} x2={l[0].x} y2={l[0].y} stroke="var(--color-field)" strokeWidth={2} strokeDasharray="3 6" />; })}
      <path d={path} fill="none" stroke="var(--color-strain)" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" />
      {first && <circle cx={first.x} cy={first.y} r={6} fill="var(--color-ground)" stroke="var(--color-ink)" strokeWidth={3} />}
      {last && <circle cx={last.x} cy={last.y} r={live ? 8 : 6} fill="var(--color-ink)" stroke="var(--color-panel)" strokeWidth={3} />}
    </svg>
  );
}

/** Puls je Minute um die Nacht herum. `chosen` hebt eine Schlafphase in ihrer Farbe hervor. */
export function NightChart({ from, start, end, hr, stages, chosen }: { from: number; start: number; end: number; hr: (number | null)[]; stages: Stage[]; chosen: StageKind | null }) {
  const [ref, width] = useWidth(), [at, setAt] = useState<number | null>(null), id = useId();
  const height = 250, top = 8, h = height - top - 28, left = 34, plot = Math.max(1, width - left);
  const max = hr.reduce<number>((m, v) => Math.max(m, v ?? 0), 0) > 108 ? 150 : 110, ticks = max === 150 ? [30, 60, 90, 120, 150] : [30, 50, 70, 90, 110];
  const x = (t: number) => left + ((t - from) / 60 / Math.max(1, hr.length - 1)) * plot, y = (v: number) => top + h - ((Math.max(30, v) - 30) / (max - 30)) * h;
  /** Linie zwischen zwei Zeiten, mit Lücken, wo der Strap nichts gemessen hat. */
  const line = (a: number, b: number, area = false) => {
    let d = "", first = 0, last = 0;
    const close = () => { if (d && area && last) { d += `L${last.toFixed(1)} ${top + h}L${first.toFixed(1)} ${top + h}Z`; last = 0; } };
    let open = false;
    for (let i = Math.max(0, Math.round((a - from) / 60)); i <= Math.min(hr.length - 1, Math.round((b - from) / 60)); i++) {
      const v = hr[i];
      if (v === null) { close(); open = false; continue; }
      last = x(from + i * 60);
      if (!open) first = last;
      d += `${open ? "L" : "M"}${last.toFixed(1)} ${y(v).toFixed(1)}`;
      open = true;
    }
    close();
    return d;
  };
  const picked = stages.filter((s) => s.kind === chosen), v = at === null ? null : hr[at], color = "var(--color-sleep)";
  return (
    <div>
      <Readout>{at === null ? "Puls in der Nacht" : <><b className="font-semibold text-ink">{v === null ? "keine Messung" : `${v} bpm`}</b> {clock(from + at * 60)}</>}</Readout>
      <div ref={ref}>
        {width > 0 && (
          <svg width={width} height={height} role="img" aria-label={`Puls in der Nacht von ${clock(start)} bis ${clock(end)}`} tabIndex={0} className="block touch-pan-y select-none"
            onPointerDown={(e) => setAt(pick(e, left, plot, hr.length))} onPointerMove={(e) => setAt(pick(e, left, plot, hr.length))} onPointerLeave={() => setAt(null)} onBlur={() => setAt(null)} onKeyDown={arrows(hr.length, at, setAt)}>
            <defs><linearGradient id={id} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={color} stopOpacity={0.32} /><stop offset="1" stopColor={color} stopOpacity={0} /></linearGradient></defs>
            {ticks.map((t) => <text key={t} x={26} y={y(t) + 5} textAnchor="end" className="figure fill-soft text-sm">{t}</text>)}
            <path d={line(start, end, true)} fill={`url(#${id})`} />
            {picked.map((s) => <rect key={s.start} x={x(s.start)} width={Math.max(1.5, x(s.end) - x(s.start))} y={top} height={h} fill={`var(--color-${s.kind})`} opacity={0.16} />)}
            <g fill="none" stroke={color} strokeWidth={1.5} strokeLinejoin="round"><path d={line(from, start)} opacity={0.4} /><path d={line(end, from + hr.length * 60)} opacity={0.4} /><path d={line(start, end)} opacity={chosen ? 0.45 : 1} /></g>
            {picked.map((s) => <path key={s.start} d={line(s.start, s.end)} fill="none" stroke={`var(--color-${s.kind})`} strokeWidth={2} strokeLinejoin="round" />)}
            {[start, end].map((t, i) => <g key={t}><line x1={x(t)} x2={x(t)} y1={top} y2={top + h} stroke="#fff" strokeOpacity={0.8} strokeWidth={1.5} strokeDasharray="5 4" /><circle cx={x(t)} cy={top + h} r={4} fill="#fff" /><text x={x(t) + (i ? 4 : -4)} y={height - 4} textAnchor={i ? "end" : "start"} className="figure fill-ink text-base">{clock(t)}</text></g>)}
            {at !== null && <line x1={x(from + at * 60)} x2={x(from + at * 60)} y1={top} y2={top + h} stroke="var(--color-soft)" />}
            {at !== null && v !== null && <circle cx={x(from + at * 60)} cy={y(v)} r={5} fill={color} stroke="var(--color-ground)" strokeWidth={2} />}
          </svg>
        )}
      </div>
    </div>
  );
}
