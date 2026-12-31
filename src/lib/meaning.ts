import { answerOf } from "./behaviors";
import { clock, fine, hours, num } from "./format";
import { bedSpan, calmness, NIGHTS_NEEDED, NORMAL, roofOf, SLEEP_WEIGHTS, sleepScore, strainNeed, type Contributor, type Day, type Vital, type VitalId } from "./metrics";
import { shiftDay, type DayKey, type Journal } from "./model";
import { nameOf } from "./sports";
import { sleepVerdict, verdict } from "./verdict";

type Days = Map<DayKey, Day>;
type Of = { day: Day; days: Days; vitals: Vital[]; journal: Journal; /** Der Tag läuft noch. */ today: boolean };
const VITAL: Record<VitalId, { name: string; say: (v: number) => string; /** Diese Richtung ist ungünstig, 0 heißt beide. */ bad: 1 | -1 | 0; /** Gründe, die zu diesem Wert passen können. */ fits: Cause["id"][]; else: string }> = {
  hrv: { name: "Deine HRV", say: (v) => `${fine(v)} ms`, bad: -1, fits: ["krank", "alkohol", "spaet", "last", "essen", "kurz", "stress"], else: "Alkohol, spätes Essen, Stress oder ein beginnender Infekt" },
  rhr: { name: "Dein Ruhepuls", say: (v) => `${fine(v)} bpm`, bad: 1, fits: ["krank", "alkohol", "spaet", "last", "essen", "stress"], else: "Alkohol, spätes Essen, Stress oder ein beginnender Infekt" },
  breath: { name: "Deine Atemfrequenz", say: (v) => `${num(v, 1)} pro Minute`, bad: 0, fits: ["krank", "alkohol", "last"], else: "ein Infekt, Alkohol oder eine warme Nacht" },
  temperature: { name: "Deine Hauttemperatur", say: (v) => `${num(v, 2)} °C`, bad: 0, fits: ["krank", "alkohol"], else: "Zimmer, Decke, Alkohol oder ein beginnender Infekt" },
  spo2: { name: "Dein Blutsauerstoff", say: (v) => `${fine(v)} %`, bad: -1, fits: ["krank"], else: "ein locker sitzender Strap, eine Schlafposition mit Druck auf den Arm oder große Höhe" },
};
const listed = (v: string[]) => (v.length > 1 ? `${v.slice(0, -1).join(", ")} und ${v.at(-1)}` : v[0]);
const one = (n: number, single: string, more: string) => `${n} ${n === 1 ? single : more}`;
const mean = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null);
const back = (days: Days, key: DayKey, n: number) => Array.from({ length: n }, (_, i) => days.get(shiftDay(key, i - n))).filter((d) => d !== undefined);

type Cause = { id: "krank" | "alkohol" | "essen" | "spaet" | "last" | "kurz" | "stress"; text: string };
/** Was am Tag davor und in der Nacht auffiel. Es passt zeitlich, bewiesen ist damit nichts. */
function causesOf({ day, days, journal }: Of): Cause[] {
  const out: Cause[] = [], prev = days.get(shiftDay(day.key, -1)), tags = journal[shiftDay(day.key, -1)], yes = (id: string) => answerOf(tags, id) === true, night = day.sleep?.night;
  if (["krank", "fieber", "erkaeltung"].some(yes)) out.push({ id: "krank", text: "dein Eintrag im Tagebuch, dass du krank warst" });
  if (yes("alkohol")) out.push({ id: "alkohol", text: "der Alkohol am Vortag" });
  const late = night && prev?.workouts.filter((w) => w.workout.end <= night.start && night.start - w.workout.end < 3 * 3600 && (w.stats.strain ?? 0) >= 8).at(-1);
  if (late) out.push({ id: "spaet", text: `das Training am Abend bis ${clock(late.workout.end)} Uhr` });
  const usual = mean(back(days, shiftDay(day.key, -1), 28).flatMap((d) => d.strain ?? []));
  if (prev?.strain != null && prev.strain >= Math.max(11, (usual ?? 0) * 1.25)) out.push({ id: "last", text: `die hohe Belastung am Vortag (${num(prev.strain, 1)})` });
  if (yes("essen")) out.push({ id: "essen", text: "das späte Essen" });
  if (day.sleep && day.need - day.sleep.asleep >= 45) out.push({ id: "kurz", text: `der kurze Schlaf (${hours(day.need - day.sleep.asleep)} h unter deinem Bedarf)` });
  if (yes("stress")) out.push({ id: "stress", text: "der stressige Tag" });
  return out;
}
function why(of: Of, fits: Cause["id"][], other: string) {
  const found = causesOf(of).filter((c) => fits.includes(c.id)).slice(0, 2).map((c) => c.text);
  return found.length ? `Dazu ${found.length > 1 ? "passen" : "passt"} ${listed(found)}.` : `Aus deinen Daten geht kein klarer Grund hervor. Häufig sind es ${other}.`.replace("sind es ein ", "ist es ein ");
}

/** So viele Punkte Erholung bringt oder kostet ein Teil gegenüber einer normalen Nacht. */
function points(day: Day, factor: Contributor["factor"]) {
  const list = day.recovery?.contributors ?? [], c = list.find((x) => x.factor === factor);
  return c && day.recovery!.score !== null ? { n: Math.round(((c.score - NORMAL) * c.weight) / list.reduce((n, x) => n + x.weight, 0)), extreme: roofOf(c) <= day.recovery!.score! + 0.5 } : null;
}
function effect(day: Day, factor: Contributor["factor"], what = "Das") {
  const p = points(day, factor);
  if (!p) return "";
  if (p.extreme) return `${what} begrenzt deine Erholung stark.`;
  return Math.abs(p.n) < 1 ? "Auf deine Erholung wirkt sich das kaum aus." : `${what} ${p.n > 0 ? "bringt dir" : "kostet dich"} etwa ${one(Math.abs(p.n), "Punkt", "Punkte")} Erholung.`;
}
function vitalText(id: VitalId, of: Of): string {
  const { day, days, vitals } = of, m = VITAL[id], v = vitals.find((x) => x.id === id), value = v?.value ?? null;
  if (value === null || !v) return "";
  const is = `${m.name} liegt bei ${m.say(value)}`;
  if (!v.range) { const left = NIGHTS_NEEDED - back(days, day.key, 60).filter((d) => d.sleep?.[id] != null).length; return `${is}. Was für dich normal ist, weiß Pulswerk nach ${one(Math.max(1, left), "weiteren Nacht", "weiteren Nächten")}. Erst dann zählt der Wert in deine Erholung.`; }
  const middle = (v.range[0] + v.range[1]) / 2, high = value > middle, off = v.state !== "gut", way = high ? "höher" : "niedriger";
  if (!off) return `${is}, das ist normal für dich oder besser. ${effect(day, id)}`.replace("normal für dich oder besser", m.bad && (high ? 1 : -1) !== m.bad && Math.abs(value - middle) > (v.range[1] - v.range[0]) / 4 ? "besser als sonst" : "normal für dich");
  return `${is}, ${v.state === "auffällig" ? "deutlich" : "etwas"} ${way} als sonst. ${effect(day, id)} ${id === "breath" && !high ? "" : why(of, id === "temperature" && !high ? [] : m.fits, id === "temperature" && !high ? "ein kühles Zimmer oder ein locker sitzender Strap" : m.else)}`;
}

/** Verlorene Punkte im Schlafwert durch einen Teil. */
function lost(day: Day, part: keyof typeof SLEEP_WEIGHTS, v: number) {
  const known = Object.entries(SLEEP_WEIGHTS).filter(([k]) => (k !== "rhythm" || day.rhythm !== null) && (k !== "calm" || day.nightStress)).reduce((n, [, w]) => n + w, 0);
  const n = Math.round((SLEEP_WEIGHTS[part] * (100 - Math.max(0, Math.min(100, v)))) / known);
  return n < 1 ? "Im Schlafwert kostet dich das nichts." : `Im Schlafwert kostet dich das ${one(n, "Punkt", "Punkte")}.`;
}
/** Punkte, die im Schlafwert nur deshalb fehlen, weil die Nacht zu kurz war. */
function lostSleep(day: Day, s: NonNullable<Day["sleep"]>) {
  const of = (asleep: number) => sleepScore({ asleep, need: day.need, efficiency: s.efficiency, rhythm: day.rhythm, stress: day.nightStress }), n = of(day.need) - of(s.asleep);
  return n < 1 ? "Im Schlafwert kostet dich das nichts." : `Im Schlafwert kostet dich das ${one(n, "Punkt", "Punkte")}.`;
}
/** Warum der Bedarf höher ist als das Grundmaß. */
function needWhy({ needs: n }: Day) {
  const more = [n.debt >= 5 && `der Schlafmangel der letzten Nächte (${n.debt} min)`, n.strain >= 5 && `die Belastung am Vortag (${n.strain} min)`].filter((x): x is string => !!x);
  return more.length ? ` Deinen Bedarf ${more.length > 1 ? "erhöhten" : "erhöhte"} ${listed(more)}.` : "";
}
/** Was in den Nächten davor üblich war, sobald es genug sind. */
function usually(days: Days, day: Day) {
  const v = back(days, day.key, 30).flatMap((d) => d.nightStress?.hoch ?? []);
  return v.length < NIGHTS_NEEDED ? "" : `, im Schnitt deiner letzten Nächte waren es ${num(mean(v)!)} %`;
}
function sleepText(id: string, of: Of): string {
  const { day, days, vitals } = of, s = day.sleep;
  if (id === "erholung") return day.recovery?.score != null ? verdict(day.recovery, vitals) ?? "" : "";
  if (id === "mangel") return day.shortfall === null ? "" : day.shortfall < 10 ? "Du schläfst zuletzt genug, dein Bedarf steigt dadurch nicht." : `Dir fehlen zuletzt im Schnitt ${hours(day.shortfall)} h pro Nacht zum Schlafziel.${day.needs.debt ? ` Darum lag dein Bedarf zuletzt um ${day.needs.debt} min höher.` : ""} Am schnellsten baust du das ab, wenn du ein paar Nächte früher ins Bett gehst.`;
  if (!s) return "";
  const missing = day.need - s.asleep;
  if (id === "schlafwert") {
    // Fehlt Schlaf, klänge „bringt dir Punkte“ wie ein Widerspruch.
    const p = missing > 20 ? points(day, "sleep") : null;
    return `${sleepVerdict(day, null)!.text} ${p && !p.extreme && p.n >= 0 ? "Weil der Rest der Nacht passte, kostet dich das kaum Erholung." : effect(day, "sleep", "Der ganze Schlafwert")}`;
  }
  if (id === "dauer" || id === "bedarf") return missing > 10 ? `Dir fehlten ${hours(missing)} h zu deinem Bedarf von ${hours(day.need)} h. ${lostSleep(day, s)}${needWhy(day)}` : `Du hast deinen Bedarf von ${hours(day.need)} h gedeckt. Mehr bringt eine Nacht an dieser Stelle nicht.`;
  if (id === "bett") return `Du warst ${hours((s.night.end - s.night.start) / 60)} h im Bett und hast davon ${hours(s.asleep)} h geschlafen. ${missing > 10 ? `Für deinen Bedarf hättest du etwa ${hours(missing / Math.max(0.5, s.efficiency / 100))} h länger liegen müssen.` : "Für deinen Bedarf hat das gereicht."}`;
  if (id === "effizienz") return s.efficiency >= 90 ? `Du lagst nur ${num(s.awake)} min wach, das ist sehr gut.` : `Du lagst ${s.awake >= 60 ? `${hours(s.awake)} h` : `${num(s.awake)} min`} wach. ${lost(day, "efficiency", s.efficiency)}${s.efficiency < 85 ? ` ${why(of, ["alkohol", "spaet", "essen", "stress", "krank"], "Koffein am Nachmittag, Licht, Lärm oder ein zu warmes Zimmer")}` : ""}`;
  if (id === "nachtstress") { const h = day.nightStress?.hoch; return h == null ? "" : h < 10 ? `Hoher Stress machte ${num(h)} % der Nacht aus, das ist eine ruhige Nacht.` : `Hoher Stress machte ${num(h)} % der Nacht aus${usually(days, day)}. ${lost(day, "calm", calmness(day.nightStress!))} ${why(of, ["krank", "alkohol", "spaet", "essen", "last", "stress"], "Alkohol, spätes Essen oder ein beginnender Infekt")}`; }
  if (id === "konstanz") {
    if (day.rhythm === null) return "";
    if (day.rhythm >= 80) return "Deine Zeiten sind sehr gleichmäßig, das hilft beim Einschlafen.";
    const [bed, up] = bedSpan(s.night), old = back(days, day.key, 4).flatMap((d) => (d.sleep ? [bedSpan(d.sleep.night)] : [])), from = bed - (mean(old.map((x) => x[0])) ?? bed), to = up - (mean(old.map((x) => x[1])) ?? up);
    const parts = [Math.abs(from) >= 20 && `${hours(Math.abs(from))} h ${from > 0 ? "später" : "früher"} eingeschlafen`, Math.abs(to) >= 20 && `${hours(Math.abs(to))} h ${to > 0 ? "später" : "früher"} aufgewacht`].filter((x): x is string => !!x);
    return `${parts.length ? `Du bist ${listed(parts)} als im Schnitt der vier Nächte davor.` : "Deine Zeiten schwankten in den Nächten davor."} ${lost(day, "rhythm", day.rhythm)}`;
  }
  if (id === "erholsam") {
    const deep = (d: Day) => (d.sleep ? d.sleep.night.minutes.tief + (d.sleep.night.minutes.rem ?? 0) : null), v = deep(day)!, usual = mean(back(days, day.key, 30).flatMap((d) => deep(d) ?? [])), low = usual !== null && v < usual * 0.85;
    return `Tief- und REM-Schlaf machten ${num((v / s.asleep) * 100)} % deines Schlafs aus.${usual === null ? "" : low ? ` Das sind ${hours(usual - v)} h weniger als sonst. ${missing > 45 ? "Vor allem der REM-Schlaf liegt in den letzten Stunden der Nacht, und die Nacht war kurz." : why(of, ["alkohol", "krank", "spaet", "essen", "stress"], "Alkohol, Stress oder ein unruhiges Schlafzimmer")}` : " Die Menge ist für dich normal oder besser."} In den Schlafwert zählt das nicht direkt.`;
  }
  return "";
}

/** Belastung und Bewegung. Wochenwerte laufen über die letzten sieben Tage. */
function loadText(id: string, { day, days, today }: Of): string {
  const now = today ? "bisher" : "an diesem Tag", week = [...back(days, day.key, 6), day], sum = (f: (d: Day) => number) => week.reduce((n, d) => n + f(d), 0);
  const most = (f: (w: Day["workouts"][number]) => number) => day.workouts.filter((w) => f(w) > 0).sort((a, b) => f(b) - f(a))[0], active = day.workouts.reduce((n, w) => n + w.stats.active / 60, 0);
  const goal = (v: number, aim: number) => (v >= aim ? "Damit erreichst du den Bereich, der für dein Körperalter am günstigsten ist." : `Am günstigsten für dein Körperalter wären ${hours(aim)} h, es fehlen noch ${hours(aim - v)} h.`);
  if (id === "last") {
    if (day.strain === null) return "";
    const w = most((x) => x.stats.load), more = strainNeed(day.strain);
    return `${w ? `Am meisten brachte ${now} deine Aktivität ${nameOf(w.workout)} (${num(w.stats.strain ?? 0, 1)}).` : `Die Belastung von ${num(day.strain, 1)} kam ${now} ohne Training zusammen, nur aus deinem Alltag.`} ${more ? `Dein Schlafbedarf für die Nacht danach steigt dadurch um ${more} min.` : "Dein Schlafbedarf steigt dadurch nicht."}`;
  }
  if (id === "zonen13") { const v = sum((d) => d.zones[1] + d.zones[2] + d.zones[3]); return `In den letzten sieben Tagen waren es ${hours(v)} h. ${goal(v, 300)}`; }
  if (id === "zonen45") { const v = sum((d) => d.zones[4] + d.zones[5]); return `In den letzten sieben Tagen waren es ${hours(v)} h. ${goal(v, 50)}${v > 150 ? " So viel harte Zeit braucht dafür auch viel Erholung." : ""}`; }
  if (id === "kraft") { const v = sum((d) => d.workouts.reduce((n, w) => n + (w.workout.sport === "strength" ? w.stats.active / 60 : 0), 0)); return `In den letzten sieben Tagen waren es ${hours(v)} h. ${v > 60 ? "Für dein Körperalter reichen 0:30 bis 1:00 h, mehr dient vor allem Kraft und Muskeln." : goal(v, 30)}`; }
  if (id === "training") return active ? `Du hast ${now} ${hours(active)} h trainiert, am längsten ${nameOf(most((w) => w.stats.active)!.workout)}.${day.strain === null ? "" : ` Deine Belastung liegt damit bei ${num(day.strain, 1)}.`}` : `Du hast ${now} nicht trainiert. Ruhetage gehören dazu, in ihnen passt sich dein Körper an.`;
  if (id === "steps") return day.steps === null ? "" : day.steps >= 8000 ? `Mit ${num(day.steps)} Schritten hast du die 8.000 erreicht, ab denen es für dein Körperalter kaum noch besser wird.` : `Für dein Körperalter sind 8.000 Schritte am günstigsten, ${today ? "dir fehlen heute noch" : "es fehlten"} ${num(8000 - day.steps)}. Das sind rund ${Math.max(5, Math.round((8000 - day.steps) / 500) * 5)} Minuten Gehen.`;
  if (id === "kalorien") { const k = day.workouts.reduce((n, w) => n + (w.stats.kcal ?? 0), 0); return day.kcal === null ? "" : k ? `Rund ${num(k)} kcal davon kamen ${now} vom Training, der Rest vor allem vom Grundumsatz.` : `Das kommt ${now} vor allem vom Grundumsatz und von Alltagsbewegung.`; }
  return "";
}

/** Was der Wert dieses Tages bedeutet: wie er steht, was er bewirkt und was dahinterstecken kann. Leer, wenn er fehlt. */
export function meaning(id: string, of: Of): string {
  return (id in VITAL ? vitalText(id as VitalId, of) : sleepText(id, of) || loadText(id, of)).replace(/\s+/g, " ").trim();
}
