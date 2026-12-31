import { niceTicks, Readout, RIGHT, Table, TOP, usePick, useWidth } from "./charts";

type Axis = { name: string; format: (v: number) => string };
const BOTTOM = 40, short = (f: Axis["format"]) => (v: number) => f(v).replace(/ .*/, "");
/** Punktwolke aus zwei Werten, ein Punkt je Tag, älteste zuerst. Gestrichelt die Schnitte beider Werte. */
export function ScatterChart({ points, lit, x: ax, y: ay, height = 240 }: { points: { key: string; label: string; x: number; y: number }[]; /** Der hervorgehobene Tag. */ lit: string | null; x: Axis; y: Axis; height?: number }) {
  const [ref, width] = useWidth(), plot = Math.max(1, width - RIGHT), h = height - TOP - BOTTOM;
  const span = (v: number[]) => { const low = Math.min(...v), high = Math.max(...v), pad = Math.max((high - low) * 0.1, 1); return [low - pad, high + pad] as const; }, mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
  const xs = points.map((p) => p.x), ys = points.map((p) => p.y), [x0, x1] = span(xs), [y0, y1] = span(ys), x = (v: number) => ((v - x0) / (x1 - x0)) * plot, y = (v: number) => TOP + h - ((v - y0) / (y1 - y0)) * h, mx = mean(xs), my = mean(ys);
  const near = (px: number, py: number) => points.reduce((best, p, i) => (Math.hypot(x(p.x) - px, y(p.y) - py) < Math.hypot(x(points[best].x) - px, y(points[best].y) - py) ? i : best), 0);
  const [at, touch] = usePick(points.length, 0, plot, near), chosen = at === null ? null : points[at], say = (p: { x: number; y: number }) => `${ay.name} ${ay.format(p.y)}, ${ax.name} ${ax.format(p.x)}`;
  const own = points.find((p) => p.key === lit), dash = { stroke: "var(--color-soft)", strokeWidth: 1.5, strokeDasharray: "6 4" };
  return (
    <div>
      <Readout>{chosen ? <><b className="font-semibold text-ink">{ay.format(chosen.y)} · {ax.format(chosen.x)}</b> {chosen.label}</> : `${ay.name} in ${ay.format(0).split(" ")[1]}, ${points.length} Nächte`}</Readout>
      <div ref={ref}>{width > 0 && (
        <svg width={width} height={height} role="img" aria-label={`${ay.name} und ${ax.name} aus ${points.length} Nächten. Im Schnitt ${say({ x: mx, y: my })}.${own ? ` ${own.label}: ${say(own)}.` : ""}`} {...touch}>
          {niceTicks(y0, y1, 5).map((v) => <g key={v}><line x1={0} x2={plot} y1={y(v)} y2={y(v)} stroke="var(--color-line)" /><text x={width} y={y(v) + 4} textAnchor="end" className="fill-soft text-sm tabular-nums">{short(ay.format)(v)}</text></g>)}
          {niceTicks(x0, x1, 5).map((v) => <text key={v} x={Math.max(8, Math.min(plot - 8, x(v)))} y={TOP + h + 16} textAnchor="middle" className="fill-soft text-sm tabular-nums">{short(ax.format)(v)}</text>)}
          <text x={plot / 2} y={height - 4} textAnchor="middle" className="fill-soft text-sm">{ax.name} in {ax.format(0).split(" ")[1]}</text>
          <line x1={0} x2={plot} y1={y(my)} y2={y(my)} {...dash} /><line x1={x(mx)} x2={x(mx)} y1={TOP} y2={TOP + h} {...dash} />
          {points.map((p, i) => p !== own && <circle key={p.key} cx={x(p.x)} cy={y(p.y)} r={4.5} fill="var(--color-curve)" fillOpacity={0.35 + (0.65 * (i + 1)) / points.length} stroke="var(--color-ground)" strokeWidth={1.5} />)}
          {own && <circle cx={x(own.x)} cy={y(own.y)} r={7} fill="var(--color-ink)" stroke="var(--color-ground)" strokeWidth={2} />}
          {chosen && <circle cx={x(chosen.x)} cy={y(chosen.y)} r={10} fill="none" stroke="var(--color-ink)" strokeWidth={2} />}
        </svg>)}</div>
      <Table rows={points.map((p) => ({ key: p.key, label: p.label, text: say(p) })).reverse()} />
    </div>
  );
}
