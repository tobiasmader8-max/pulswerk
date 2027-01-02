import type { Workout } from "./model";

/** Dieselbe Aktivität: Mindestens die Hälfte dessen, was der Strap erkannt hat, liegt in der eigenen Aufzeichnung. */
export const twin = (strap: Workout, own: Pick<Workout, "start" | "end">) => Math.min(strap.end, own.end) - Math.max(strap.start, own.start) >= (strap.end - strap.start) / 2;

/** Solange hier eine Aktivität läuft, gehört dazu, was der Strap in dieser Zeit erkennt. Gespeichert bleibt es: Nach dem Beenden verbindet `unite` beides, nach dem Verwerfen steht es wieder da. */
export const withoutRunning = (list: Workout[], from: number | null, to: number) => (from === null ? list : list.filter((w) => !w.strap || !twin(w, { start: from, end: to })));

/** Nimmt der Strap mit auf, was hier schon gestartet wurde, bleibt eine Aktivität. Sein lückenloser Puls ergänzt die eigene. */
export function unite(list: Workout[]): Workout[] {
  const own = list.filter((w) => !w.strap), extra = new Map<Workout, [number, number][]>(), fit = new Map<Workout, number>(), rest: Workout[] = [];
  for (const s of list) {
    if (!s.strap) continue;
    const match = own.find((o) => twin(s, o));
    if (match && s.vo2max) fit.set(match, s.vo2max);
    if (match) extra.set(match, [...(extra.get(match) ?? []), ...s.hr, ...(s.after ?? [])]); else rest.push(s);
  }
  return [...rest, ...own.map((x) => {
    const o = fit.has(x) ? { ...x, vo2max: fit.get(x) } : x;
    const all = extra.get(x) ?? [], more = all.filter(([t]) => t >= o.start && t < o.end), after = all.filter(([t]) => t >= o.end);
    if (!all.length) return o;
    const seconds = new Set(more.map(([t]) => t));
    return { ...o, after, hr: [...more, ...o.hr.filter(([t]) => !seconds.has(Math.round(t)))].sort((a, b) => a[0] - b[0]) };
  })];
}

/** So lange darf eine Pause sein, damit zwei erkannte Stücke eine Aktivität bleiben. */
const GAP = 600;
/** Unberührt vom Nutzer. Wer die Sportart ändert, nimmt ihr den Namen des Straps. */
export const untouched = (w: Workout) => !!w.strap && !w.kept && !w.fit && w.name !== undefined;
const sum = (a: number | null, b: number | null) => (a === null || b === null ? null : a + b);

function link(a: Workout, b: Workout): Workout {
  const x = a.strap!, y = b.strap!, same = x.zones && y.zones && String(x.zones.limits) === String(y.zones.limits) && x.zones.seconds.length === y.zones.seconds.length;
  const { vo2max = a.vo2max } = b;
  return {
    ...a, end: b.end, after: b.after, pauses: [...a.pauses, ...(b.start > a.end ? [[a.end, b.start] as [number, number]] : []), ...b.pauses], hr: [...a.hr, ...b.hr], track: [...a.track, ...b.track],
    distance: a.distance === null && b.distance === null ? null : (a.distance ?? 0) + (b.distance ?? 0), ...(vo2max && { vo2max }), parts: [...(a.parts ?? [a.id]), b.id],
    strap: { active: (x.active ?? a.end - a.start) + (y.active ?? b.end - b.start), kcal: sum(x.kcal, y.kcal), ...(same && { zones: { limits: x.zones!.limits, seconds: x.zones!.seconds.map((s, i) => s + y.zones!.seconds[i]) } }) },
  };
}
/** Verbindet, was der Strap in Stücken erkannt hat: gleiche Sportart, kurze Pause, nichts dazwischen. Gespeichert bleiben die einzelnen Stücke. */
export function join(list: Workout[]): Workout[] {
  const out: Workout[] = [];
  for (const w of [...list].sort((a, b) => a.start - b.start)) {
    const last = out.at(-1);
    if (last && untouched(last) && untouched(w) && last.sport === w.sport && last.name === w.name && w.start >= last.end && w.start - last.end < GAP) out[out.length - 1] = link(last, w); else out.push(w);
  }
  return out;
}
