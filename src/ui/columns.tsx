import { Readout, Table, usePick, useWidth } from "./charts";

export type Column = {
  key: string; /** Leer heißt ohne Beschriftung. */ tick: string; label: string; /** Der Wert in Worten, null ohne Messung. */ text: string | null;
  parts?: { from: number; to: number; color: string }[]; above?: string; below?: string;
};
export type Track = { name: string; color: string; values: (number | null)[]; format?: (v: number) => string };
type Axis = { min: number; max: number; ticks: number[]; axis: (v: number) => string; /** Größere Werte liegen tiefer, etwa bei Uhrzeiten. */ down?: boolean };

/** Säulen und Linien über gleich breiten Zeitabschnitten: gestapelt, schwebend oder mit Verlauf darüber. `plain` ist die kleine Fassung ohne Antippen. */
export function ColumnChart({ columns, tracks = [], min, max, ticks, axis, down = false, lit, height = 250, label, idle, plain = false }: Axis & { columns: Column[]; tracks?: Track[]; /** Hinterlegter Tag. */ lit?: string; height?: number; label: string; idle?: string; plain?: boolean }) {
  const right = plain ? 0 : 44, top = 24, bottom = 24, [ref, width] = useWidth(), plot = Math.max(1, width - right), [at, touch] = usePick(columns.length, 0, plot), n = columns.length;
  const h = height - top - bottom, slot = plot / n, w = Math.min(24, Math.max(2, slot - 2)), x = (i: number) => (i + 0.5) * slot, share = (v: number) => (Math.max(min, Math.min(max, v)) - min) / (max - min), y = (v: number) => top + (down ? share(v) : 1 - share(v)) * h, chosen = at === null ? null : columns[at];
  const path = (values: (number | null)[]) => { let on = false; return values.map((v, i) => { if (v === null) return ""; const p = `${on ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`; on = true; return p; }).join(""); };
  const said = `${label}. ${columns.map((c) => `${c.label}: ${c.text ?? "keine Messung"}`).join(". ")}`;
  return (
    <div>
      {!plain && <Readout>{chosen ? <><b className="font-semibold text-ink">{chosen.text ?? "keine Messung"}</b> {chosen.label}</> : idle}</Readout>}
      <div ref={ref}>{width > 0 && <svg width={width} height={height} role="img" aria-label={n <= 7 ? said : label} {...(plain ? {} : touch)}>
        {columns.map((c, i) => c.key === lit && <rect key={c.key} x={x(i) - Math.min(slot, 44) / 2} width={Math.min(slot, 44)} y={2} height={height - 2} rx={6} fill="var(--color-raised)" />)}
        {ticks.map((v) => <g key={v}><line x1={0} x2={plot} y1={y(v)} y2={y(v)} stroke="var(--color-line)" />{!plain && <text x={width} y={y(v) + 4} textAnchor="end" className="fill-soft text-xs tabular-nums">{axis(v)}</text>}</g>)}
        {columns.map((c, i) => {
          const parts = c.parts?.filter((p) => p.to > p.from) ?? [], edges = c.parts?.length ? c.parts.flatMap((p) => [y(p.from), y(p.to)]) : null;
          return (
            <g key={c.key}>
              <g opacity={at === null || at === i ? 1 : 0.5}>{parts.map((p, k) => { const a = Math.min(y(p.from), y(p.to)), tall = Math.abs(y(p.from) - y(p.to)) - (k < parts.length - 1 ? 1.5 : 0); return <rect key={k} x={x(i) - w / 2} width={w} y={a + (k < parts.length - 1 ? 1.5 : 0)} height={Math.max(1, tall)} rx={parts.length === 1 ? Math.min(3, w / 2) : 0} fill={p.color} />; })}</g>
              {edges && c.above && <text x={x(i)} y={Math.min(...edges) - 6} textAnchor="middle" className="fill-ink text-xs font-medium tabular-nums">{c.above}</text>}
              {edges && c.below && <text x={x(i)} y={Math.max(...edges) + 14} textAnchor="middle" className="fill-ink text-xs font-medium tabular-nums">{c.below}</text>}
              {c.tick && <text x={x(i)} y={height - 7} textAnchor={x(i) < 14 ? "start" : "middle"} className={`text-xs tabular-nums ${c.key === lit ? "fill-ink font-semibold" : "fill-soft"}`}>{c.tick}</text>}
            </g>
          );
        })}
        {tracks.map((t) => <path key={t.name} d={path(t.values)} fill="none" stroke={t.color} strokeWidth={2} strokeLinejoin="round" />)}
        {n <= 7 && tracks.map((t, k) => t.values.map((v, i) => {
          const others = tracks.flatMap((o, j) => (j !== k && o.values[i] !== null ? [o.values[i]] : [])), under = v !== null && others.some((o) => o! > v || (o === v && k > 0));
          return v !== null && <g key={`${t.name}${i}`}><circle cx={x(i)} cy={y(v)} r={4} fill="var(--color-ground)" stroke={t.color} strokeWidth={2} />{t.format && <text x={x(i)} y={y(v) + (under ? 19 : -10)} textAnchor="middle" className="text-xs font-semibold tabular-nums" fill={t.color}>{t.format(v)}</text>}</g>;
        }))}
        {at !== null && tracks.length > 0 && <line x1={x(at)} x2={x(at)} y1={top} y2={top + h} stroke="var(--color-soft)" />}
      </svg>}</div>
      {!plain && <Table rows={[...columns].reverse().map((c) => ({ key: c.key, label: c.label, text: c.text ?? "–" }))} />}
    </div>
  );
}
export const Legend = ({ items }: { items: { name: string; color: string }[] }) => <p className="mb-1 flex flex-wrap justify-end gap-x-5 gap-y-1 text-sm" aria-hidden>{items.map((s) => <span key={s.name} className="flex items-center gap-2"><span className="size-3 rounded-xs" style={{ background: s.color }} />{s.name}</span>)}</p>;
