/**
 * Glättet einen Verlauf: alle fünf Minuten ein Mittel, in dem nahe Messungen mehr zählen (Breite rund eine halbe Stunde, bei seltenen
 * Messungen mehr). Wo längere Zeit nichts gemessen wurde, bleibt die Lücke.
 */
export function smooth(points: [number, number][]): [number, number][] {
  if (points.length < 3) return points;
  const steps = points.slice(1).map((p, i) => p[0] - points[i][0]).sort((a, b) => a - b), usual = steps[Math.floor(steps.length / 2)];
  const width = Math.max(900, usual * 1.5), step = Math.max(300, usual), out: [number, number][] = [];
  let first = 0;
  for (let t = points[0][0]; t <= points.at(-1)![0]; t += step) {
    while (points[first][0] < t - width * 2.5) first++;
    let sum = 0, weight = 0, near = Infinity;
    for (let i = first; i < points.length && points[i][0] <= t + width * 2.5; i++) {
      const d = Math.abs(points[i][0] - t), w = Math.exp(-0.5 * (d / width) ** 2);
      sum += points[i][1] * w; weight += w; near = Math.min(near, d);
    }
    if (near <= Math.max(300, usual * 1.5)) out.push([t, sum / weight]);
  }
  return out;
}
