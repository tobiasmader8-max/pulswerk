import { num } from "./format";
import { loadOf, minuteLoad, restingOf, zoneRange, type Day } from "./metrics";
import type { DayKey, Profile } from "./model";
import { adviceFor, dayOver, type Advice } from "./rest";
import { nameOf } from "./sports";

/** Was das Belastungsziel heute noch an Training verlangt. Die KI kennt die Skala nicht und rät sonst auch bei hohem Ziel zum Dehnen. */
export type Demand = { lo: number; hi: number; now: number; /** So fordernd ist das Ziel. */ level: "fordernd" | "mittel" | "leicht"; /** Noch nicht erreicht. */ open: boolean; wait: string | null; /** Minuten, die ins Ziel führen: je Pulszone und nach eigenen Einheiten. */ ways: { name: string; from: number; to: number }[] };

const five = (m: number) => Math.max(5, Math.round(m / 5) * 5), LONGEST = 180;
const usualDay = (days: Map<DayKey, Day>, today: DayKey) => {
  const rest = [...days.values()].filter((d) => d.key < today && d.seen >= 600).slice(-14).map((d) => Math.max(0, d.load - d.workouts.reduce((n, w) => n + w.stats.load, 0)));
  return rest.length ? rest.reduce((a, b) => a + b, 0) / rest.length : 0;
};
/** Ohne Ziel, mit Status oder Warnzeichen und am Abend gibt es nichts zu verlangen. */
export function demandOf(day: Day | undefined, days: Map<DayKey, Day>, p: Profile, now: number, advice: Advice | undefined = day && adviceFor(day, days, now)): Demand | null {
  if (!day || !advice?.target || advice.limit || dayOver(now)) return null;
  const [lo, hi] = advice.target, v = day.strain ?? 0, level = hi >= 15 ? "fordernd" : hi >= 11 ? "mittel" : "leicht", open = v < lo;
  // Der restliche Alltag bringt von selbst noch etwas.
  const left = usualDay(days, day.key) * Math.max(0, Math.min(1, (day.end - now) / (16 * 3600))), need = [lo, hi].map((s) => Math.max(0, loadOf(s) - day.load - left));
  const ways: Demand["ways"] = [], add = (name: string, perMinute: number) => { const from = five(need[0] / perMinute), to = Math.min(LONGEST, five(need[1] / perMinute)); if (from <= 150) ways.push({ name, from, to: Math.max(from, to) }); };
  if (open) {
    const rest = restingOf([...days.values()].flatMap((d) => d.sleep ?? []));
    for (const z of advice.wait || level === "leicht" ? [2, 3] : [2, 3, 4]) { const [a, b] = zoneRange(z, p); add(`Zone ${z}`, minuteLoad((a + b) / 2, rest, p)); }
    const own = new Map<string, { load: number; min: number; n: number }>();
    for (const { workout: w, stats: s } of [...days.values()].slice(-60).flatMap((d) => d.workouts)) { if (s.strain === null || s.active < 1200) continue; const o = own.get(nameOf(w)) ?? { load: 0, min: 0, n: 0 }; own.set(nameOf(w), { load: o.load + s.load, min: o.min + s.active / 60, n: o.n + 1 }); }
    for (const [name, o] of [...own].sort((a, b) => b[1].n - a[1].n).slice(0, 4)) if (o.load > 0) add(name, o.load / o.min);
  }
  return { lo, hi, now: v, level, open, wait: advice.wait, ways };
}
const MEANS = { fordernd: "ein richtiges, forderndes Training", mittel: "ein mittleres Training mit spürbarer Anstrengung", leicht: "eine leichte Einheit" };
/** Das Ziel in Worten für die KI. */
export function demandText(d: Demand | null): string[] {
  if (!d) return [];
  if (d.now > d.hi) return [`TRAINING HEUTE, verbindlich: Das Ziel ist mit ${num(d.now, 1)} überschritten. Schlag für heute nichts Anstrengendes mehr vor.`];
  if (!d.open) return [`TRAINING HEUTE, verbindlich: Das Ziel ist mit ${num(d.now, 1)} erreicht. Mehr ist nicht nötig, bis ${d.hi} ist Platz.`];
  const zones = d.ways.filter((w) => w.name.startsWith("Zone ")), own = d.ways.filter((w) => !w.name.startsWith("Zone ")), say = (list: Demand["ways"]) => list.map((w) => `${w.name} ${w.from === w.to ? w.from : `${w.from} bis ${w.to}`} min`).join(", ");
  return [`TRAINING HEUTE, verbindlich: Das Ziel von ${d.lo} bis ${d.hi} bedeutet ${MEANS[d.level]}, bisher sind es ${num(d.now, 1)}.${zones.length ? ` So lange dauert es jeweils allein bis ins Ziel: ${say(zones)}. Gemischt geht es auch, ${d.wait || d.level === "leicht" ? "etwa Zone 2 und 3" : "etwa Zone 3 mit Abschnitten in Zone 4"}.` : ""}${own.length ? ` Nach den eigenen Einheiten der Person: ${say(own)}.` : ""} Jeder Trainingsvorschlag für heute führt mit Art, Dauer und Zone in dieses Ziel.${d.level === "leicht" ? "" : " Dehnen, Spazieren, Ruhetag oder eine kurze lockere Runde in Zone 1 oder 2 sind als Training für heute falsch, höchstens als Zugabe zum Aufwärmen oder Ausklang."}${d.wait ? ` Sehr harte Intervalle erst wieder ${d.wait}, darum kommt die Belastung heute aus gleichmäßiger Arbeit, vor allem in Zone 3.` : ""} Andere Gründe, etwa schlechter Schlaf, stecken schon in Erholung und Ziel. Nur wenn die Person selbst Beschwerden, Müdigkeit oder zu wenig Zeit nennt, rätst du zu weniger.`];
}

const SOFT = /dehn|stretch|mobilit|mobilis|spazier|ruhetag|regenerativ|regenerier|yoga|(nur|eher|höchstens|bleib|ganz) (leicht|locker|ruhig)|(leichte|lockere|ruhige|sanfte)[smnr]? |(leicht|locker|ruhig|sanft)(es|e|er)? (bewegen|bleiben|trainieren|training|einheit|laufen|radeln|fahren)|zone\s?(1|2)(?!\s?(bis|-|–|und|\/)\s?[345])|pausier|schon dich/i, FIRM = /zone\s?[345]|(bis|-|–|und|\/)\s?[345]\b|intervall|fordernd|intensiv|hart|kräftig|zügig|tempo|schwelle/i, NIGHT = /schlaf|bett|abend|nacht|licht|koffein|bildschirm/i;
/** Ob ein Trainingstipp zu leicht für das heutige Ziel ist. Lange in Zone 2 reicht auch, wenn die genannte Dauer ins Ziel führt. */
export function tooSoft(tip: { stichwort: string; text: string }, d: Demand | null): boolean {
  const said = `${tip.stichwort}: ${tip.text}`;
  if (!d?.open || d.level === "leicht" || NIGHT.test(said) || !SOFT.test(said) || FIRM.test(said.replace(/(nicht|kein|keine|keinen|statt) (\p{L}+ )?(hart|intensiv|intervall)\p{L}*/giu, ""))) return false;
  const easy = d.ways.find((w) => w.name === "Zone 2"), min = Math.max(0, ...[...said.matchAll(/(\d+)\s?(?:min|Min)/g)].map((m) => Number(m[1])));
  return !(easy && min >= easy.from);
}
/** Der Tipp der App, wenn die KI auch beim zweiten Mal danebenliegt. */
export function ownTip(d: Demand): { stichwort: string; text: string } {
  const way = d.ways.find((w) => w.name === "Zone 3") ?? d.ways.at(-1);
  return { stichwort: d.level === "fordernd" ? "Fordernd trainieren" : "Mittel trainieren", text: way ? `Etwa ${way.from} Minuten ${way.name.startsWith("Zone ") ? `in ${way.name}` : way.name} bringen dich in dein Ziel von ${d.lo} bis ${d.hi}.` : `Dein Ziel liegt heute bei ${d.lo} bis ${d.hi}.` };
}
