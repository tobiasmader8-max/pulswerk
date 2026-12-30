import { useId } from "react";
import { Readout, Table, usePick, useWidth } from "./charts";

export type Column = {
  key: string; /** Leer heißt ohne Beschriftung. */ tick: string; /** Zweite Zeile darunter, der Tag im Monat. */ sub?: string; label: string; /** Der Wert in Worten, null ohne Messung. */ text: string | null;
  parts?: { from: number; to: number; color: string }[]; above?: string; below?: string;
};
export type Track = { name: string; color: string; values: (number | null)[]; format?: (v: number) => string };
export type Item = { name: string; color: string; /** Ring statt Kästchen, für Linien. */ ring?: boolean };
type Axis = { min: number; max: number; ticks: number[]; axis: (v: number) => string; /** Größere Werte liegen tiefer, etwa bei Uhrzeiten. */ down?: boolean };

/** Platz links für die Achse in den großen Ansichten. */
export const LEFT = 44;
export const halo = { paintOrder: "stroke", stroke: "#1c2327", strokeWidth: 3, strokeLinejoin: "round" } as const;
/** Tiefpunkt der Linie: Darüber läge die Zahl auf den beiden Strichen. */
const dips = (values: (number | null)[], i: number) => { const near = [values[i - 1], values[i + 1]].flatMap((v) => v ?? []); return near.length > 0 && near.every((v) => v > values[i]!); };

export const Legend = ({ items, right = false }: { items: Item[]; right?: boolean }) => <span className={`flex flex-wrap gap-x-5 gap-y-1 text-xs caps text-ink ${right ? "justify-end" : ""}`}>{items.map((s) => <span key={s.name} className="flex items-center gap-2"><span className={s.ring ? "size-2.5 rounded-full border-2" : "size-2.5"} style={s.ring ? { borderColor: s.color } : { background: s.color }} aria-hidden />{s.name}</span>)}</span>;

/** Drei Tage gewichtet gemittelt, damit ein ganzer Monat ruhig zu lesen ist. Erster und letzter Tag bleiben genau. */
const calm = (values: (number | null)[]) => values.map((v, i) => { const a = values[i - 1], b = values[i + 1]; return v === null || a == null || b == null ? v : (a + 2 * v + b) / 4; });
/** Weiche Linie durch alle Punkte, die nie über einen Wert hinausschießt. */
function curve(p: [number, number][]) {
  const d = p.slice(1).map((q, i) => (q[1] - p[i][1]) / (q[0] - p[i][0])), at = (i: number) => (i === 0 ? d[0] : i === p.length - 1 ? d[i - 1] : d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]));
  return `M${p[0].map((v) => v.toFixed(1)).join(" ")}${p.slice(1).map(([x, y], i) => { const [a, b] = p[i], w = (x - a) / 3; return `C${(a + w).toFixed(1)} ${(b + at(i) * w).toFixed(1)} ${(x - w).toFixed(1)} ${(y - at(i + 1) * w).toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`; }).join("")}`;
}

/** Säulen und Linien über gleich breiten Zeitabschnitten: gestapelt, schwebend oder mit Verlauf darüber. `plain` ist die Karte im Wochentrend, ohne Achse und ohne Antippen. */
export function ColumnChart({ columns, tracks = [], min, max, ticks, axis, down = false, lit, band, avg, legend, label, plain = false }: Axis & { columns: Column[]; tracks?: Track[]; /** Hervorgehobener Tag. */ lit?: string; /** Schmales Band um den Schnitt. */ band?: readonly [number, number] | null; /** Schnitt als gestrichelte Linie mit Schild an der Achse. */ avg?: number | null; legend?: Item[]; label: string; plain?: boolean }) {
  const id = useId(), n = columns.length, left = plain ? 0 : LEFT, height = plain ? 300 : 420, top = 24, bottom = 42, [ref, width] = useWidth(), plot = Math.max(1, width - left - (n > 7 ? 9 : 0)), [at, touch] = usePick(n, left, plot);
  const h = height - top - bottom, slot = plot / n, w = n <= 7 ? Math.min(18, slot * 0.38) : Math.max(1.5, slot - 1.6), x = (i: number) => left + (i + 0.5) * slot, share = (v: number) => (Math.max(min, Math.min(max, v)) - min) / (max - min), y = (v: number) => top + (down ? share(v) : 1 - share(v)) * h, chosen = at === null ? null : columns[at];
  const long = n > 7, path = (values: (number | null)[]) => { if (long) { const p = calm(values).flatMap((v, i): [number, number][] => (v === null ? [] : [[x(i), y(v)]])); return p.length ? curve(p) : ""; } let on = false; return values.map((v, i) => { if (v === null) return ""; const p = `${on ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`; on = true; return p; }).join(""); };
  const said = `${label}. ${columns.map((c) => `${c.label}: ${c.text ?? "keine Messung"}`).join(". ")}`, size = slot < 42 ? "text-xs" : "text-sm";
  return (
    <div>
      {plain ? legend && <p className="mb-1"><Legend items={legend} right /></p> : <Readout>{chosen ? <><b className="font-semibold text-ink">{chosen.text ?? "keine Messung"}</b> {chosen.label}</> : <span className="flex justify-between gap-3">{legend && <Legend items={legend} />}{long && tracks.length === 1 && <span className="ml-auto text-right">Geglättet, tippe für den Tag</span>}</span>}</Readout>}
      <div ref={ref}>{width > 0 && <svg width={width} height={height} role="img" aria-label={n <= 7 ? said : label} {...(plain ? {} : touch)}>
        <defs>{tracks.length === 1 && <linearGradient id={id} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="var(--color-sleep)" stopOpacity={0.26} /><stop offset="1" stopColor="var(--color-sleep)" stopOpacity={0} /></linearGradient>}</defs>
        {columns.map((c, i) => c.key === lit && <rect key={c.key} x={x(i) - Math.min(slot, 24) / 2} width={Math.min(slot, 24)} y={top - 4} height={height - top + 3} rx={4} fill="#fff" opacity={0.04} />)}
        {band && <rect x={left} width={plot} y={y(band[1])} height={Math.max(0, y(band[0]) - y(band[1]))} fill="#fff" opacity={0.1} />}
        {ticks.map((v) => <g key={v}><line x1={left} x2={width} y1={y(v)} y2={y(v)} stroke="var(--color-line)" />{!plain && <text x={0} y={y(v) + 4} className="fill-soft text-xs font-medium tabular-nums">{axis(v)}</text>}</g>)}
        {columns.map((c, i) => {
          const parts = c.parts?.filter((p) => p.to > p.from) ?? [], edges = c.parts?.length ? c.parts.flatMap((p) => [y(p.from), y(p.to)]) : null, ink = parts.length > 1 ? "var(--color-ink)" : c.parts?.[0].color;
          return (
            <g key={c.key}>
              <g opacity={at === null || at === i ? 1 : 0.5}>{parts.map((p, k) => { const a = Math.min(y(p.from), y(p.to)), cut = k < parts.length - 1 ? 1.5 : 0; return <rect key={k} x={x(i) - w / 2} width={w} y={a + cut} height={Math.max(1, Math.abs(y(p.from) - y(p.to)) - cut)} rx={parts.length === 1 && n <= 7 ? 2 : 0} fill={p.color} />; })}</g>
              {edges && c.above && <text x={x(i)} y={Math.min(...edges) - 7} textAnchor="middle" fill={ink} className={`${size} font-semibold tabular-nums`}>{c.above}</text>}
              {edges && c.below && <text x={x(i)} y={Math.max(...edges) + 16} textAnchor="middle" fill={ink} className={`${size} font-semibold tabular-nums`}>{c.below}</text>}
              {[c.tick, c.sub].map((t, k) => t && <text key={k} x={x(i)} y={height - (k ? 7 : 23)} textAnchor="middle" className={`text-xs tabular-nums ${c.key === lit ? "fill-ink font-semibold" : "fill-soft"}`}>{t}</text>)}
            </g>
          );
        })}
        {avg != null && <line x1={left} x2={width} y1={y(avg)} y2={y(avg)} stroke="var(--color-ink)" strokeWidth={1.5} strokeDasharray="4 3" />}
        {tracks.length === 1 && tracks.map((t) => { const known = t.values.flatMap((v, i) => (v === null ? [] : [i])); return known.length > 1 && <path key={t.name} d={`${path(t.values)}L${x(known.at(-1)!)} ${top + h}L${x(known[0])} ${top + h}Z`} fill={`url(#${id})`} />; })}
        {tracks.map((t) => <path key={t.name} d={path(t.values)} fill="none" stroke={t.color} strokeOpacity={0.75} strokeWidth={long ? 1.5 : 2} strokeLinecap="round" strokeLinejoin="round" />)}
        {tracks.map((t, k) => t.values.map((v, i) => {
          // Über eine Woche hinaus steht nur am letzten Wert eine Zahl.
          if (v === null || (n > 7 && (tracks.length > 1 || i !== t.values.findLastIndex((o) => o !== null)))) return null;
          const others = tracks.flatMap((o, j) => (j !== k && o.values[i] !== null ? [o.values[i]] : [])), under = others.length ? others.some((o) => o! > v || (o === v && k > 0)) : dips(t.values, i) && y(v) + 21 < top + h;
          return <g key={`${t.name}${i}`}><circle cx={x(i)} cy={y(v)} r={4.5} fill="#1c2327" stroke={t.color} strokeWidth={2.25} />{t.format && <text x={n > 7 ? Math.min(x(i), width - 18) : x(i)} y={y(v) + (under ? 21 : -11)} textAnchor="middle" className={`${n > 7 ? "text-sm" : size} font-semibold tabular-nums`} fill={t.color} style={halo}>{t.format(v)}</text>}</g>;
        }))}
        {avg != null && <g><rect x={0} y={y(avg) - 11} width={LEFT + 6} height={22} rx={4} fill="var(--color-ink)" /><text x={(LEFT + 6) / 2} y={y(avg) + 4} textAnchor="middle" fontSize={11} fontWeight={700} fill="var(--color-ground)">Schnitt</text></g>}
        {at !== null && tracks.length > 0 && <line x1={x(at)} x2={x(at)} y1={top} y2={top + h} stroke="var(--color-soft)" />}
      </svg>}</div>
      {!plain && <Table rows={[...columns].reverse().map((c) => ({ key: c.key, label: c.label, text: c.text ?? "–" }))} />}
    </div>
  );
}
