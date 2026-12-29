import type { Workout } from "./model";

/** Dieselbe Aktivität: Mindestens die Hälfte dessen, was der Strap erkannt hat, liegt in der eigenen Aufzeichnung. */
export const twin = (strap: Workout, own: Workout) => Math.min(strap.end, own.end) - Math.max(strap.start, own.start) >= (strap.end - strap.start) / 2;

/** Nimmt der Strap mit auf, was hier schon gestartet wurde, bleibt eine Aktivität. Sein lückenloser Puls ergänzt die eigene. */
export function unite(list: Workout[]): Workout[] {
  const own = list.filter((w) => !w.strap), extra = new Map<Workout, [number, number][]>(), rest: Workout[] = [];
  for (const s of list) {
    if (!s.strap) continue;
    const match = own.find((o) => twin(s, o));
    if (match) extra.set(match, [...(extra.get(match) ?? []), ...s.hr]); else rest.push(s);
  }
  return [...rest, ...own.map((o) => {
    const more = extra.get(o)?.filter(([t]) => t >= o.start && t < o.end);
    if (!more?.length) return o;
    const seconds = new Set(more.map(([t]) => t));
    return { ...o, hr: [...more, ...o.hr.filter(([t]) => !seconds.has(Math.round(t)))].sort((a, b) => a[0] - b[0]) };
  })];
}
