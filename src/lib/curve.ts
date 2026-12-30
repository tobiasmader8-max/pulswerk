/** Drei Tage gewichtet gemittelt, damit ein ganzer Monat ruhig zu lesen ist. Erster und letzter Tag bleiben genau. */
export const calm = (values: (number | null)[]) => values.map((v, i) => { const a = values[i - 1], b = values[i + 1]; return v === null || a == null || b == null ? v : (a + 2 * v + b) / 4; });
/** Gerade von Punkt zu Punkt. Zwischen zwei Nächten gibt es keine Messung, ein Bogen täuschte dort einen Verlauf vor. */
export const straight = (p: [number, number][]) => p.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("");
/** Mittel über `reach` Tage davor und danach, nahe Tage zählen mehr. Für lange Zeiträume. */
export const drift = (values: (number | null)[], reach: number) => values.map((v, i) => {
  if (v === null) return null;
  let sum = 0, weight = 0;
  for (let k = -reach; k <= reach; k++) { const o = values[i + k]; if (o != null) { const w = reach + 1 - Math.abs(k); sum += o * w; weight += w; } }
  return sum / weight;
});
