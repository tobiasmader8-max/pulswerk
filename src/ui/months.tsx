import { useId } from "react";
import { drift, straight } from "../lib/curve";
import { dateShort } from "../lib/format";
import type { DayKey } from "../lib/model";
import { BLOCK, blocksOf, BLOCKS } from "../lib/months";
import { halo, LEFT } from "./columns";
import { Fade, Readout, Table, usePick, useWidth } from "./charts";

/** Ein halbes Jahr: der geglättete Verlauf dahinter, davor je 30 Tage ein Strich mit Schnitt und Veränderung. */
export function MonthChart({ values, ticks, axis, brief, format, change, good, label, flat = false }: { values: { key: DayKey; value: number | null }[]; ticks: number[]; axis: (v: number) => string; brief: (v: number) => string; format: (v: number) => string; /** Veränderung in Worten, leer wenn keine. */ change: (from: number, to: number) => string; good: 1 | -1 | 0; label: string; flat?: boolean }) {
  const id = useId(), height = flat ? 330 : 420, top = 24, bottom = 26, [ref, width] = useWidth(), plot = Math.max(1, width - LEFT), [at, touch] = usePick(BLOCKS, LEFT, plot), blocks = blocksOf(values), slot = plot / BLOCKS, h = height - top - bottom;
  const min = ticks[0], max = ticks.at(-1)!, y = (v: number) => top + (1 - (Math.max(min, Math.min(max, v)) - min) / (max - min)) * h, x = (i: number) => LEFT + ((i + 0.5) / (BLOCK * BLOCKS)) * plot;
  // Lücken bis drei Tage überbrückt die Linie, längere bleiben offen.
  const runs: [number, number][][] = [], soft = drift(values.map((v) => v.value), 6);
  let last = -9; soft.forEach((v, i) => { if (v === null) return; if (i - last > 4) runs.push([]); runs.at(-1)!.push([x(i), y(v)]); last = i; });
  const rows = blocks.map((b, i) => { const before = i ? blocks[i - 1].mean : null, text = b.mean === null || before === null ? "" : change(before, b.mean), up = text ? Math.sign(b.mean! - before!) : 0; return { ...b, text, tone: !up || !good ? "var(--color-ink)" : up === good ? "var(--color-gut)" : "var(--color-warm)", span: `${dateShort(b.from)} bis ${dateShort(b.to)}` }; });
  const say = (r: (typeof rows)[number]) => (r.mean === null ? "zu wenige Werte" : `${format(r.mean)}${r.text ? `, ${r.text}` : ""}`);
  return (
    <div>
      <Readout>{at === null ? "Schnitt je 30 Tage, Linie geglättet" : <><b className="font-semibold text-ink">{say(rows[at])}</b> {rows[at].span}</>}</Readout>
      <div ref={ref}>{width > 0 && <svg width={width} height={height} role="img" aria-label={`${label}. ${rows.map((r) => `${r.span}: ${say(r)}`).join(". ")}`} {...touch}>
        {ticks.map((v) => <g key={v}><line x1={LEFT} x2={width} y1={y(v)} y2={y(v)} stroke="var(--color-line)" /><text x={0} y={y(v) + 4} className="font-medium fill-soft text-sm tabular-nums">{axis(v)}</text></g>)}
        <defs><Fade id={id} from={Math.min(top + h, ...runs.flat().map((p) => p[1]))} to={top + h} /></defs>
        {runs.map((p) => <g key={p[0][0]}><path d={`${straight(p)}V${top + h}H${p[0][0]}Z`} fill={`url(#${id})`} /><path d={straight(p)} fill="none" stroke="var(--color-curve)" strokeWidth={1.5} strokeLinecap="round" opacity={0.7} /></g>)}
        {rows.map((r, i) => { const mid = LEFT + (i + 0.5) * slot, low = r.mean !== null && y(r.mean) + 22 > top + h; return (
          <g key={r.from} opacity={at === null || at === i ? 1 : 0.45}>
            <text x={mid} y={height - 7} textAnchor="middle" className={`text-sm ${at === i ? "fill-ink font-semibold" : "fill-soft"}`}>{r.month}</text>
            {r.mean !== null && <><line x1={LEFT + i * slot + 1.5} x2={LEFT + (i + 1) * slot - 1.5} y1={y(r.mean)} y2={y(r.mean)} stroke={r.tone} strokeWidth={3} strokeLinecap="round" />
              <text x={mid} y={y(r.mean) - 9} textAnchor="middle" className={`fill-ink font-semibold tabular-nums ${slot < 48 && brief(r.mean).length > 5 ? "text-sm" : "text-sm"}`} style={halo}>{brief(r.mean)}</text>
              {r.text && <text x={mid} y={y(r.mean) + (low ? -26 : 18)} textAnchor="middle" className="text-sm font-semibold tabular-nums" fill={r.tone} style={halo}>{r.text}</text>}</>}
          </g>
        ); })}
      </svg>}</div>
      <Table rows={[...rows].reverse().map((r) => ({ key: r.from, label: r.span, text: say(r) }))} />
    </div>
  );
}

export type WeekBar = { from: DayKey; to: DayKey; /** null ohne Messung. */ sum: number | null; parts: { from: number; to: number; color: string }[] };
export type WeekBlock = { from: DayKey; to: DayKey; month: string; mean: number | null };
/** Ein halbes Jahr als Wochensäulen, gedämpft im Hintergrund. Davor je vier Wochen ein Strich mit Schnitt und Veränderung. */
export function WeeksChart({ weeks, blocks, ticks, axis, format, brief, good, label }: { weeks: WeekBar[]; blocks: WeekBlock[]; ticks: number[]; axis: (v: number) => string; format: (v: number) => string; brief: (v: number) => string; good: 1 | -1 | 0; label: string }) {
  const height = 420, top = 24, bottom = 26, [ref, width] = useWidth(), plot = Math.max(1, width - LEFT), [at, touch] = usePick(weeks.length, LEFT, plot), slot = plot / weeks.length, wide = plot / blocks.length, h = height - top - bottom, y = (v: number) => top + (1 - v / ticks.at(-1)!) * h, w = Math.min(10, slot * 0.68);
  const rows = blocks.map((b, i) => { const before = i ? blocks[i - 1].mean : null, share = b.mean === null || !before ? 0 : Math.round((b.mean / before - 1) * 100); return { ...b, text: share ? `${share > 0 ? "+" : "−"}${Math.abs(share)}%` : "", tone: !share || !good ? "var(--color-ink)" : Math.sign(share) === good ? "var(--color-gut)" : "var(--color-warm)", span: `${dateShort(b.from)} bis ${dateShort(b.to)}` }; });
  const say = (r: (typeof rows)[number]) => (r.mean === null ? "zu wenige Werte" : `Ø ${format(r.mean)} pro Woche${r.text ? `, ${r.text}` : ""}`), one = at === null ? null : weeks[at];
  return (
    <div>
      <Readout>{one ? <><b className="font-semibold text-ink">{one.sum === null ? "keine Messung" : format(one.sum)}</b> {dateShort(one.from)} bis {dateShort(one.to)}</> : "Säulen je Woche, Striche im Schnitt aus vier Wochen"}</Readout>
      <div ref={ref}>{width > 0 && <svg width={width} height={height} role="img" aria-label={`${label}. ${rows.map((r) => `${r.span}: ${say(r)}`).join(". ")}`} {...touch}>
        {ticks.map((v) => <g key={v}><line x1={LEFT} x2={width} y1={y(v)} y2={y(v)} stroke="var(--color-line)" /><text x={0} y={y(v) + 4} className="font-medium fill-soft text-sm tabular-nums">{axis(v)}</text></g>)}
        {weeks.map((b, i) => { const parts = b.parts.filter((p) => p.to > p.from); return <g key={b.from} opacity={at === i ? 1 : 0.28}>{parts.map((p, k) => { const cut = k < parts.length - 1 ? 1.5 : 0; return <rect key={k} x={LEFT + (i + 0.5) * slot - w / 2} width={w} y={y(p.to) + cut} height={Math.max(1, y(p.from) - y(p.to) - cut)} fill={p.color} />; })}</g>; })}
        {rows.map((r, i) => { const x = LEFT + i * wide + 2; return (
          <g key={r.from}>
            <text x={x + wide / 2} y={height - 7} textAnchor="middle" className="fill-soft text-sm">{r.month}</text>
            {r.mean !== null && <g opacity={at === null ? 1 : 0.45}><line x1={x + 1} x2={x + wide - 5} y1={y(r.mean)} y2={y(r.mean)} stroke={r.tone} strokeWidth={3} strokeLinecap="round" />
              <text x={x} y={y(r.mean) - 9} className="fill-ink text-sm font-semibold tabular-nums" style={halo}>{brief(r.mean)}</text>
              {r.text && <text x={x} y={y(r.mean) + (y(r.mean) + 22 > top + h ? -26 : 18)} className="text-sm font-semibold tabular-nums" fill={r.tone} style={halo}>{r.text}</text>}</g>}
          </g>
        ); })}
      </svg>}</div>
      <Table rows={[...rows].reverse().map((r) => ({ key: r.from, label: r.span, text: say(r) }))} />
    </div>
  );
}
