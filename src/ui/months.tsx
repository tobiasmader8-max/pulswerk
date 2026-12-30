import { dateShort } from "../lib/format";
import type { DayKey } from "../lib/model";
import { BLOCK, blocksOf, BLOCKS } from "../lib/months";
import { Readout, Table, usePick, useWidth } from "./charts";

/** Ein halbes Jahr: die Tageswerte blass dahinter, davor je 30 Tage ein Strich mit Schnitt und Veränderung. */
export function MonthChart({ values, ticks, axis, brief, format, change, good, color, label, height = 270 }: { values: { key: DayKey; value: number | null }[]; ticks: number[]; axis: (v: number) => string; brief: (v: number) => string; format: (v: number) => string; /** Veränderung in Worten, leer wenn keine. */ change: (from: number, to: number) => string; good: 1 | -1 | 0; color: string; label: string; height?: number }) {
  const right = 44, top = 24, bottom = 26, [ref, width] = useWidth(), plot = Math.max(1, width - right), [at, touch] = usePick(BLOCKS, 0, plot), blocks = blocksOf(values), slot = plot / BLOCKS, h = height - top - bottom;
  const min = ticks[0], max = ticks.at(-1)!, y = (v: number) => top + (1 - (Math.max(min, Math.min(max, v)) - min) / (max - min)) * h, x = (i: number) => ((i + 0.5) / (BLOCK * BLOCKS)) * plot;
  // Lücken bis drei Tage überbrückt die Linie, längere bleiben offen.
  let last = -9; const path = values.map((v, i) => { if (v.value === null) return ""; const p = `${i - last <= 4 ? "L" : "M"}${x(i).toFixed(1)} ${y(v.value).toFixed(1)}`; last = i; return p; }).join("");
  const rows = blocks.map((b, i) => { const before = i ? blocks[i - 1].mean : null, text = b.mean === null || before === null ? "" : change(before, b.mean), up = text ? Math.sign(b.mean! - before!) : 0; return { ...b, text, tone: !up || !good ? "var(--color-ink)" : up === good ? "var(--color-gut)" : "var(--color-warm)", span: `${dateShort(b.from)} bis ${dateShort(b.to)}` }; });
  const say = (r: (typeof rows)[number]) => (r.mean === null ? "zu wenige Werte" : `${format(r.mean)}${r.text ? `, ${r.text}` : ""}`), halo = { paintOrder: "stroke", stroke: "#24292c", strokeWidth: 4, strokeLinejoin: "round" } as const;
  return (
    <div>
      <Readout>{at === null ? "Schnitt je 30 Tage, dahinter die Tageswerte" : <><b className="font-semibold text-ink">{say(rows[at])}</b> {rows[at].span}</>}</Readout>
      <div ref={ref}>{width > 0 && <svg width={width} height={height} role="img" aria-label={`${label}. ${rows.map((r) => `${r.span}: ${say(r)}`).join(". ")}`} {...touch}>
        {ticks.map((v) => <g key={v}><line x1={0} x2={plot} y1={y(v)} y2={y(v)} stroke="var(--color-line)" /><text x={width} y={y(v) + 4} textAnchor="end" className="fill-soft text-xs tabular-nums">{axis(v)}</text></g>)}
        <path d={path} fill="none" stroke={color} strokeWidth={1.5} strokeLinejoin="round" opacity={0.35} />
        {rows.map((r, i) => { const mid = (i + 0.5) * slot, low = r.mean !== null && y(r.mean) + 22 > top + h; return (
          <g key={r.from} opacity={at === null || at === i ? 1 : 0.45}>
            <text x={mid} y={height - 7} textAnchor="middle" className={`text-xs ${at === i ? "fill-ink font-semibold" : "fill-soft"}`}>{r.month}</text>
            {r.mean !== null && <><line x1={i * slot + 1.5} x2={(i + 1) * slot - 1.5} y1={y(r.mean)} y2={y(r.mean)} stroke={r.tone} strokeWidth={3} strokeLinecap="round" />
              <text x={mid} y={y(r.mean) - 9} textAnchor="middle" className="fill-ink text-sm font-semibold tabular-nums" style={halo}>{brief(r.mean)}</text>
              {r.text && <text x={mid} y={y(r.mean) + (low ? -26 : 18)} textAnchor="middle" className="text-xs font-semibold tabular-nums" fill={r.tone} style={halo}>{r.text}</text>}</>}
          </g>
        ); })}
      </svg>}</div>
      <Table rows={[...rows].reverse().map((r) => ({ key: r.from, label: r.span, text: say(r) }))} />
    </div>
  );
}
