import type { Night, Stage, StageKind } from "../strap/history";
import { dayKey, dayStart, emptyData, shiftDay, type Data, type TrackPoint, type Workout } from "./model";
import { trackDistance } from "./geo";

/** Erfundene Werte zum Ansehen. Immer dieselben für denselben Tag, nie gespeichert. */
function random(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export function demoData(now = Date.now() / 1000, days = 45): Data {
  const data = emptyData(), today = dayKey(now), m = data.minutes;
  let last: string[] = [];
  for (let back = days; back >= 0; back--) {
    const key = shiftDay(today, -back), day = dayStart(key), rnd = random(Math.round(day / 3600));
    const around = (spread: number) => (rnd() + rnd() + rnd() - 1.5) * spread;
    const form = Math.sin(back / 4) * 0.8 + around(0.8) - (rnd() < 0.14 ? 2 : 0) - (last.includes("alkohol") ? 1.1 : 0) + (last.includes("gedehnt") ? 0.4 : 0); // ab und zu eine schlechte Nacht
    const rest = Math.round(51 - form * 3), hrv = 62 + form * 11;

    // Nacht
    const start = Math.round((day - 3600 * (1.2 + around(0.9))) / 60) * 60, length = Math.round(440 + form * 25 + around(60));
    const stages: Stage[] = [], sums: Record<StageKind, number> = { wach: 0, leicht: 0, tief: 0, rem: 0 };
    let t = start, left = length;
    const add = (kind: StageKind, min: number) => { min = Math.min(left, Math.max(2, Math.round(min))); if (left <= 0) return; stages.push({ kind, start: t, end: t + min * 60 }); sums[kind] += min; t += min * 60; left -= min; };
    add("wach", 6 + rnd() * 8);
    for (let c = 0; left > 0; c++) { add("leicht", 20 + rnd() * 16); add("tief", Math.max(3, 38 - c * 10 + rnd() * 10)); add("leicht", 14 + rnd() * 14); add("rem", 9 + c * 8 + rnd() * 8); if (rnd() > 0.45) add("wach", 2 + rnd() * 7); }
    const end = t;
    if (end < now) {
      const night: Night = { time: end + 60, start, end, stages, score: null, heartRate: rest + 5, minutes: { ...sums } };
      data.nights.push(night);
      for (let s = start; s < end; s += 300) data.samples.push({ kind: "hrv", time: s, value: Math.round(hrv + around(18)) });
      for (let s = start; s < end; s += 600) data.samples.push({ kind: "breath", time: s, value: Math.round(14.5 - form * 0.4 + around(1.6)) }, { kind: "oxygen", time: s, value: Math.min(100, Math.round(96.5 + around(2))) });
      const warm = 33.6 + around(0.3);
      for (const g of stages) for (let s = g.start; s < g.end; s += 60) {
        const p = (s - start) / (end - start), dip = Math.sin(p * Math.PI) * 6;
        m.put(s, Math.round(rest + 8 - dip + (g.kind === "wach" ? 9 : g.kind === "rem" ? 4 : 0) + around(3)), 0, true);
        m.putStress(s, Math.max(1, Math.round(17 - form * 9 + (g.kind === "wach" ? 28 : g.kind === "rem" ? 12 : 0) + around(12))));
        m.putTemperature(s, warm + Math.sin(p * 3) * 0.4);
      }
    }

    if (back && rnd() > 0.15) last = data.journal[key] = ["alkohol", "koffein", "bildschirm", "gedehnt"].filter(() => rnd() < 0.3);

    if (back % 3 === 0) data.weights[key] = Math.round((79.6 - (days - back) * 0.035 + around(0.7)) * 10) / 10;

    // Training
    const plan = [null, "run", "strength", null, "bike", "run", "walk"][(Math.round(day / 86400) % 7 + 7) % 7];
    const from = day + 3600 * (17 + Math.round(rnd() * 4) / 4), took = plan === "bike" ? 74 : plan === "strength" ? 52 : plan === "walk" ? 48 : 38 + Math.round(rnd() * 14);
    const training = plan && from + took * 60 < now ? workout(plan, from, took * 60, rnd) : null;
    // Kleinigkeiten, die der Strap nebenbei erkennt.
    if (back % 3 === 1) for (const [h, min] of [[8, 7], [12.5, 9]]) if (day + h * 3600 + min * 60 < now) data.workouts.unshift({ id: `demo-kurz-${day + h * 3600}`, sport: "walk", name: "Gehen", start: day + h * 3600, end: day + h * 3600 + min * 60, pauses: [], hr: [], track: [], distance: null, strap: { active: min * 60, kcal: null } });
    if (training) data.workouts.unshift(training);

    // Tag
    for (let s = Math.max(end, day); s < Math.min(day + 86400 - 5400, now); s += 60) {
      const h = (s - day) / 3600, inside = training && s >= training.start && s < training.end;
      const moving = inside ? training.sport !== "strength" && training.sport !== "bike" : (h > 7.6 && h < 8.1) || (h > 12.4 && h < 12.9) || rnd() < 0.04;
      const steps = moving ? Math.round(inside && training.sport === "run" ? 164 + around(8) : 92 + around(40)) : rnd() < 0.2 ? Math.round(rnd() * 14) : 0;
      const live = inside ? training.hr.find((x) => x[0] >= s)?.[1] : undefined;
      if (rnd() < 0.93) m.putStress(s, Math.max(3, Math.min(97, Math.round(36 - form * 8 + Math.sin(h * 1.3 + back) * 16 + Math.sin(h * 5) * 9 + around(8)))));
      m.put(s, Math.round(live ?? rest + 14 + (moving ? 26 : 4) + around(9)), Math.max(0, steps), true);
    }
  }
  m.changed.clear();
  return data;
}

function workout(sport: string, start: number, seconds: number, rnd: () => number): Workout {
  const top = { run: 166, bike: 148, strength: 132, walk: 104 }[sport]!, hr: Workout["hr"] = [], track: TrackPoint[] = [];
  for (let s = 0; s <= seconds; s += 5) {
    const warm = 1 - Math.exp(-s / 260), wave = sport === "strength" ? Math.sin(s / 45) * 14 : sport === "run" ? Math.sin(s / 190) * 7 : Math.sin(s / 300) * 11;
    hr.push([start + s, Math.round(74 + (top - 74) * warm + wave * warm + (rnd() - 0.5) * 4)]);
  }
  if (sport !== "strength") {
    // Eine erfundene Runde, kein echter Ort.
    const pace = { run: 2.95, bike: 7.1, walk: 1.45 }[sport]!, round = pace * seconds, r = round / 7.4 / 111_000, lat0 = 47 + rnd(), lon0 = 11 + rnd();
    for (let s = 0; s <= seconds; s += 6) {
      const a = (s / seconds) * 2 * Math.PI, k = r * (1 + 0.24 * Math.sin(3 * a + 1) + 0.12 * Math.sin(7 * a));
      track.push([start + s, lat0 + k * Math.sin(a), lon0 + (k * Math.cos(a) * 1.25) / Math.cos((lat0 * Math.PI) / 180), 480 + 26 * Math.sin(a * 2), 5]);
    }
  }
  const last = hr.at(-1)![1], slow = 150 + rnd() * 130, after: Workout["hr"] = [];
  for (let s = 5; s < 840; s += 5) after.push([start + seconds + s, Math.round(76 + (last - 76) * Math.exp(-s / slow) + (rnd() - 0.5) * 3)]);
  return { id: `demo-${start}`, sport, start, end: start + seconds, pauses: [], hr, after, track, distance: track.length ? Math.round(trackDistance(track, [])) : null };
}
