/** Drei Tage gewichtet gemittelt, damit ein ganzer Monat ruhig zu lesen ist. Erster und letzter Tag bleiben genau. */
export const calm = (values: (number | null)[]) => values.map((v, i) => { const a = values[i - 1], b = values[i + 1]; return v === null || a == null || b == null ? v : (a + 2 * v + b) / 4; });
/** Weiche Linie durch alle Punkte, die nie über einen Wert hinausschießt. */
export function curve(p: [number, number][]) {
  const d = p.slice(1).map((q, i) => (q[1] - p[i][1]) / (q[0] - p[i][0])), at = (i: number) => (i === 0 ? d[0] : i === p.length - 1 ? d[i - 1] : d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]));
  return `M${p[0].map((v) => v.toFixed(1)).join(" ")}${p.slice(1).map(([x, y], i) => { const [a, b] = p[i], w = (x - a) / 3; return `C${(a + w).toFixed(1)} ${(b + at(i) * w).toFixed(1)} ${(x - w).toFixed(1)} ${(y - at(i + 1) * w).toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`; }).join("")}`;
}
/** Mittel über `reach` Tage davor und danach, nahe Tage zählen mehr. Für lange Zeiträume. */
export const drift = (values: (number | null)[], reach: number) => values.map((v, i) => {
  if (v === null) return null;
  let sum = 0, weight = 0;
  for (let k = -reach; k <= reach; k++) { const o = values[i + k]; if (o != null) { const w = reach + 1 - Math.abs(k); sum += o * w; weight += w; } }
  return sum / weight;
});
