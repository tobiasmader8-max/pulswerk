import { statusOn, type StatusKind } from "./status";
import { local } from "./zone";
import { rideStats, type RideStats } from "./ride";
import type { Night } from "../strap/history";
import { cooldown, type Cooldown } from "./cooldown";
import { pausedSeconds } from "./geo";
import { napOf } from "./behaviors";
import { untouched } from "./twins";
import { dayKey, dayStart, shiftDay, weekdayOf, type Data, type DayKey, type Journal, type Minutes, type Plan, type Profile, type Sample, type Workout } from "./model";

/** Die Rechenwege folgen docs/algorithms/calculations.md von unstrap, siehe THIRD_PARTY_NOTICES.md. */

const mean = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null);
export function median(v: number[]): number {
  const s = [...v].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export const NIGHTS_NEEDED = 7;
type Baseline = { center: number; spread: number };
/** Das Übliche: Median und Streuung der letzten 60 Nächte. Einzelne Ausreißer verschieben es kaum. */
export function baseline(values: number[], floor: number): Baseline | null {
  const v = values.slice(-60);
  if (v.length < NIGHTS_NEEDED) return null;
  const center = median(v);
  return { center, spread: Math.max(floor, 1.4826 * median(v.map((x) => Math.abs(x - center)))) };
}

/** So viele Punkte bringt ein ganz üblicher Wert. Jeder Teil der Erholung ist darauf geeicht, darüber ist er besser als sonst, darunter schlechter. */
export const NORMAL = 62;
/** `z` zählt in eigenen Streuungen: eine darunter ergibt rund 18 Punkte, eine darüber 92. Steilheit und Mitte sind so gewählt, dass die Erholung nah an der von Bevel liegt. */
const toScore = (z: number) => 100 / (1 + Math.exp(-(2 * z + Math.log(NORMAL / (100 - NORMAL)))));
/** Für Temperatur und Atmung, die nur abziehen: flacher, und `z` ist nie über null. */
const toMalus = (z: number) => (2 * NORMAL) / (1 + Math.exp(-1.2 * z));
/** Kleine Abweichungen gelten als Rauschen. */
const deadZone = (z: number) => Math.sign(z) * Math.max(0, Math.abs(z) - 0.5);

// ---------- Puls ----------

export function maxHr(p: Profile): number {
  return p.maxHr ?? (p.age ? Math.round(208 - 0.7 * p.age) : 190);
}
/** Höchstpuls und Zonen, wie sie an diesem Tag galten. Eine Änderung zählt erst ab ihrem Datum, damit alte Belastungen bleiben, wie sie waren. */
export function profileAt(p: Profile, key: DayKey): Profile {
  const old = p.past?.find((x) => key < x.until);
  return old ? { ...p, maxHr: old.maxHr, zones: old.zones } : p;
}
/** Hält beim Ändern des Profils fest, was bis gestern galt. */
export function keepPast(old: Profile, next: Profile, today: DayKey): Profile {
  // Wer Alter oder Höchstpuls zum ersten Mal einträgt, ersetzt nur die Vorgabe, die nie zu ihm gehörte.
  if (old.maxHr === null && old.age === null && old.zones === null) return next;
  const same = maxHr(old) === maxHr(next) && String(zoneBounds(old)) === String(zoneBounds(next)), past = old.past ?? [];
  return same || past.at(-1)?.until === today ? { ...next, past: old.past } : { ...next, past: [...past, { until: today, maxHr: maxHr(old), zones: zoneBounds(old) }].slice(-40) };
}
const reserve = (hr: number, rest: number, max: number) => clamp((hr - rest) / (max - rest), 0, 1.2);
/** Belastung einer Minute nach Banister. */
const trimp = (x: number, sex: Profile["sex"]) => (sex === "w" ? x * 0.86 * Math.exp(1.67 * x) : x * 0.64 * Math.exp(1.92 * x));
/**
 * Was Muskelarbeit je Minute zusätzlich zum Puls belastet. Beim Heben bleibt der Puls niedriger als die Arbeit, die dahintersteckt.
 * Gewichte und Wiederholungen kennt Pulswerk nicht, darum zählen nur Sportart und Dauer, höchstens 90 Minuten. Eine eigene Schätzung: Eine Stunde Kraft bringt etwa so viel wie eine halbe Stunde lockeres Laufen.
 */
const MUSCLE: Record<string, number> = { strength: 0.6, climb: 0.4, hiit: 0.3 };
const muscleLoad = (sport: string, seconds: number) => (MUSCLE[sport] ?? 0) * Math.min(90, seconds / 60);
export const strainOf = (load: number) => 21 * (1 - Math.exp(-load / 180));
/** Die Last hinter einer Belastung, umgekehrt zu `strainOf`. */
export const loadOf = (strain: number) => -180 * Math.log(1 - Math.min(strain, 20.9) / 21);
/** Last einer Minute bei diesem Puls. */
export const minuteLoad = (hr: number, rest: number, p: Profile) => trimp(reserve(hr, rest, maxHr(p)), p.sex);

/** Untergrenzen der Zonen 1 bis 5: selbst eingetragen oder ab 50 % des Höchstpulses in Schritten von 10 %. */
export const zoneBounds = (p: Profile) => p.zones ?? [1, 2, 3, 4, 5].map((z) => Math.ceil((maxHr(p) * (4 + z)) / 10));
export const zoneOf = (hr: number, bounds: number[]) => bounds.filter((b) => Math.round(hr) >= b).length;
export const zoneRange = (zone: number, p: Profile) => { const b = zoneBounds(p); return [b[zone - 1], zone === 5 ? Math.max(maxHr(p), b[4]) : b[zone] - 1] as const; };

// ---------- Nacht ----------

export type NightStats = {
  night: Night; asleep: number; awake: number; efficiency: number;
  hrv: number | null; rhr: number | null; breath: number | null; spo2: number | null; temperature: number | null;
  /** HRV, in der Tiefschlaf dreifach zählt und Wachzeit gar nicht. Nur für die Erholung, angezeigt wird `hrv`. */ hrvDeep?: number | null;
  /** Schlaf am Tag davor, aus dem Tagebuch. */ nap?: number;
  /** Genug Messwerte, um Teil des Üblichen zu werden. */
  valid: boolean;
  /** Falsch, wenn der Strap offenbar auf dem Tisch lag: keine HRV und Raumtemperatur. */
  worn: boolean;
};

/**
 * Kennzahlen einer Nacht. `strap` enthält HRV und Ruhepuls, die der Strap selbst berechnet hat. Sind sie angegeben, gilt nur seine Reihe,
 * auch wenn für diese Nacht ein Wert fehlt: Zwei Messarten in einem Verlauf ergäben Sprünge, die es nicht gab.
 */
export function nightStats(raw: Night, minutes: Minutes, samples: Sample[], strap: { hrv?: number | null; rhr?: number | null } = {}): NightStats {
  const night = { ...raw, minutes: stageMinutes(raw) };
  const inside = samples.filter((s) => s.time >= night.start && s.time <= night.end);
  const of = (kind: Sample["kind"], least: number, lo: number, hi: number) => {
    const v = inside.filter((s) => s.kind === kind && s.value >= lo && s.value <= hi).map((s) => s.value);
    return v.length >= least ? mean(v) : null;
  };
  const hr: (number | null)[] = [], temp: number[] = [];
  for (let t = night.start; t < night.end; t += 60) {
    hr.push(minutes.hr(t));
    const c = minutes.temperature(t);
    if (c !== null) temp.push(c);
  }
  // Ruhepuls: die ruhigste halbe Stunde der Nacht.
  let rhr: number | null = null, sum = 0, n = 0;
  hr.forEach((v, i) => {
    if (v !== null) { sum += v; n++; }
    const old = i >= 30 ? hr[i - 30] : null;
    if (old !== null) { sum -= old; n--; }
    if (i >= 29 && n >= 20) rhr = Math.min(rhr ?? 999, sum / n);
  });
  // Der Strap rundet seinen Nachtwert auf ganze ms. Bestätigen ihn die einzelnen Messungen, gilt deren genauer Schnitt.
  const { tief, leicht, rem, wach } = night.minutes, asleep = tief + leicht + (rem ?? 0), own = of("hrv", 1, 5, 200), hrv = strap.hrv === undefined || (own !== null && strap.hrv !== null && Math.abs(own - strap.hrv) <= 0.5) ? own : strap.hrv;
  // Im Tiefschlaf ist der Puls am ruhigsten, dort sagt die HRV am meisten über die Erholung.
  let pulses = 0, weights = 0, calm = 0, all = 0;
  const kinds = night.stages.filter((g) => g.kind === "tief" || g.kind === "wach");
  for (const x of kinds.length ? inside : []) if (x.kind === "hrv" && x.value >= 5 && x.value <= 200) {
    const kind = kinds.find((g) => x.time >= g.start && x.time < g.end)?.kind, w = kind === "wach" ? 0 : kind === "tief" ? DEEP : 1;
    pulses += x.value * w; weights += w; all++; if (w === DEEP) calm++;
  }
  // Minutenpuls hält der Strap nur etwa zwei Tage, HRV je Minute rund sieben. Beides belegt, dass er getragen wurde.
  const good = Math.max(hr.filter((v) => v !== null).length, inside.filter((s) => s.kind === "hrv" && s.value >= 5 && s.value <= 200).length);
  return {
    night, asleep, awake: wach, efficiency: clamp(Math.round((asleep / Math.max(1, (night.end - night.start) / 60)) * 100), 0, 100),
    hrv, hrvDeep: all >= 30 && calm >= 5 ? pulses / weights : null, rhr: strap.rhr !== undefined ? strap.rhr : rhr, breath: of("breath", 5, 5, 40), spo2: of("oxygen", 5, 80, 100),
    temperature: temp.length >= 30 ? mean(temp) : null,
    valid: night.end - night.start >= 3 * 3600 && (strap.hrv === undefined ? of("hrv", 6, 5, 200) !== null && good >= 120 : hrv !== null),
    worn: own !== null || hrv !== null || temp.length < 10 || mean(temp)! >= 30,
  };
}

const DEEP = 3;
/** Minuten je Phase aus dem Verlauf, damit Summe, Balken und Kurve zusammenpassen. In den Summen des Straps kann mehr stecken als diese Nacht. */
function stageMinutes({ stages, minutes }: Night): Night["minutes"] {
  // Bei 50 Abschnitten ist seine Liste voll und womöglich abgeschnitten.
  if (!stages.length || stages.length >= 50) return minutes;
  const sum = (kind: Night["stages"][number]["kind"]) => Math.round(stages.reduce((n, s) => (s.kind === kind ? n + (s.end - s.start) / 60 : n), 0));
  return { tief: sum("tief"), leicht: sum("leicht"), wach: sum("wach"), rem: minutes.rem === null ? null : sum("rem") };
}

/** Mittlerer Puls im Schlaf und in der Wachzeit davor, ohne Aktivitäten. Braucht zwei Stunden Puls in der Nacht und vier am Tag. */
export function dayNightPulse({ night }: NightStats, before: number | null, minutes: Minutes, workouts: Workout[]): { awake: number | null; asleep: number | null } {
  const from = Math.max(before ?? 0, night.start - 18 * 3600), busy = [...workouts.filter((w) => w.end > from && w.start < night.start), ...night.stages.filter((s) => s.kind === "wach")];
  const pulse = (a: number, b: number, least: number) => { const v = minutes.pulse(a, b).flatMap(([t, hr]) => (busy.some((x) => t >= x.start && t < x.end) ? [] : hr)); return v.length < least ? null : mean(v); };
  return { awake: pulse(from, night.start - 60, 240), asleep: pulse(night.start, night.end - 60, 120) };
}
/**
 * Pulsabfall in Prozent: wie weit der Puls im Schlaf unter dem üblichen am Tag liegt, dem Schnitt der letzten 14 Tage.
 * Gegen den Tag davor allein sähe die Nacht nach einem aufregenden Tag besser aus, obwohl das Herz nicht ruhiger schlug.
 */
export function pulseDip(pulses: { awake: number | null; asleep: number | null }[]): number | null {
  const usual = mean(pulses.slice(-14).flatMap((p) => p.awake ?? [])), asleep = pulses.at(-1)?.asleep ?? null;
  return usual === null || asleep === null ? null : Math.round((1 - asleep / usual) * 100);
}

export type SleepInput = { asleep: number; need: number; deep: number; rem: number | null; dip: number | null; efficiency: number; rhythm: number | null };
export type SleepPart = "asleep" | "deep" | "rem" | "dip" | "efficiency" | "rhythm";
/**
 * So viele Punkte kostet jeder Teil der Nacht. Die Dauer misst der Strap gut, sie zählt am meisten. Tiefschlaf und REM schätzt er nur aus Puls und Bewegung,
 * darum kosten beide zusammen höchstens so viel wie gut zwei Stunden zu wenig Schlaf. Der Pulsabfall ist nach Werten von Bevel geschätzt, das seine Gewichte nicht nennt.
 * Die Ziele für die Phasen sind Anteile am Bedarf. Zeiten und Effizienz standen dort nicht dabei, ihre Gewichte sind selbst gewählt.
 */
export function sleepLosses(s: SleepInput): Record<SleepPart, number> {
  const short = (most: number, v: number, goal: number, from = 0) => most * (1 - clamp((v - from) / (goal - from), 0, 1));
  return {
    asleep: short(90, s.asleep, s.need), deep: short(18, s.deep, s.need * 0.14),
    // Fehlt eine Messung, gilt der Abzug einer üblichen Nacht. Sonst wäre die Nacht ohne Daten die bessere.
    rem: s.rem === null ? 1 : short(6, s.rem, s.need * 0.25), dip: s.dip === null ? 6 : short(25, s.dip, 32),
    efficiency: short(10, s.efficiency, 95, 65), rhythm: s.rhythm === null ? 3 : short(25, s.rhythm, 90, 50),
  };
}
/** Schlafwert von 0 bis 100: Er beginnt bei 100, jeder Mangel zieht ab. */
export const sleepScore = (s: SleepInput) => Math.round(clamp(100 - Object.values(sleepLosses(s)).reduce((n, v) => n + v, 0), 0, 100));
export const sleepInput = (s: NightStats, d: Pick<SleepInput, "need" | "dip" | "rhythm">): SleepInput => ({ ...d, asleep: s.asleep, deep: s.night.minutes.tief, rem: s.night.minutes.rem, efficiency: s.efficiency });

/** Einschlafen und Aufstehen in Minuten ab Mittag, damit Mitternacht eine Nacht nicht teilt. */
export function bedSpan(n: { start: number; end: number }): readonly [number, number] {
  const d = local(n.start), from = (d.getHours() * 60 + d.getMinutes() + 720) % 1440;
  return [from, from + (n.end - n.start) / 60];
}
/**
 * Gleichmäßige Schlafzeiten nach dem Gedanken des Sleep Regularity Index: Wie oft schläft oder wacht man zur selben Uhrzeit wie in den vier Nächten davor?
 * Durchgehend gleich ergibt 100, reiner Zufall 0. Braucht drei der vier Nächte.
 */
export function sleepRhythm(s: NightStats, earlier: NightStats[]): number | null {
  const last = earlier.filter((n) => s.night.end - n.night.end < 4.5 * 86400).slice(-4), [a, b] = bedSpan(s.night);
  if (last.length < 3) return null;
  const off = last.map((n) => { const [c, d] = bedSpan(n.night); return b - a + d - c - 2 * Math.max(0, Math.min(b, d) - Math.max(a, c)); });
  return clamp(Math.round(100 - (200 * mean(off)!) / 1440), 0, 100);
}
/** Stress der Nacht von 0 bis 100, je fünf Minuten gemittelt wie in der Kurve. Ohne eine halbe Stunde Messwerte leer. */
export function nightStressOf({ night }: NightStats, minutes: Minutes): number[] {
  const out: number[] = [];
  for (let t = night.start; t < night.end; t += 300) { const v = [0, 60, 120, 180, 240].flatMap((s) => (t + s < night.end ? minutes.stress(t + s) ?? [] : [])); if (v.length) out.push(mean(v)!); }
  return out.length < 6 ? [] : out;
}
/** Wie sich der Stress auf die Nacht verteilt, in Prozent. Es gelten dieselben Grenzen wie im Stressmonitor. */
export function nightStress(values: number[]): Record<StressBand, number> | null {
  if (!values.length) return null;
  const share = (band: StressBand) => (values.filter((v) => stressBand((v * 3) / 100) === band).length / values.length) * 100;
  return { niedrig: share("niedrig"), mittel: share("mittel"), hoch: share("hoch") };
}

// ---------- Erholung ----------

export type Factor = "hrv" | "rhr" | "sleep" | "temperature" | "breath" | "spo2";
export type Contributor = { factor: Factor; score: number; weight: number; value: number; usual: number | null };
export type Recovery = { score: number | null; contributors: Contributor[]; nights: number };
export type Band = "gut" | "mittel" | "niedrig";
export const bandOf = (score: number): Band => (score >= 67 ? "gut" : score >= 34 ? "mittel" : "niedrig");

/**
 * Punkte, die ein Teil gegenüber einer üblichen Nacht bringt oder kostet. HRV, Ruhepuls und Schlaf teilen sich die ganze Skala.
 * Temperatur, Atmung und Sauerstoff ziehen nur ab: Zählten sie unauffällig mit, zögen sie jede gute Nacht zur Mitte.
 */
export const pointsOf = (c: Pick<Contributor, "score" | "weight">, all: Pick<Contributor, "factor" | "weight">[]) => ((c.score - NORMAL) * c.weight) / all.reduce((n, x) => n + (CORE.includes(x.factor) ? x.weight : 0), 0);
const CORE: Factor[] = ["hrv", "rhr", "sleep"];

/**
 * So weit streuen HRV (als Anteil) und Ruhepuls mindestens. Kennt Pulswerk nur ein paar gute Wochen, wäre die eigene Streuung winzig,
 * und eine Nacht, die noch ganz normal ist, fiele ins Bodenlose.
 */
const HRV_LEAST = 0.12, RHR_LEAST = 3;

/** Höher kann die Erholung mit diesem Teil nicht werden. Die Grenze sinkt gleitend, damit ein Hundertstel Grad nie viele Punkte kostet. Temperatur und Atmung deckeln erst ab gut zwei Streuungen, darunter kosten sie nur ein paar Punkte. */
export const roofOf = (c: Pick<Contributor, "factor" | "score">) => (c.factor === "spo2" ? 100 : c.factor === "hrv" ? 25 + (75 / 31) * c.score : 45 + (55 / (c.factor === "temperature" || c.factor === "breath" ? 15 : 11.5)) * c.score);

/**
 * Wie weit die Nacht vom eigenen Üblichen entfernt ist. `earlier` sind die Nächte davor, die älteste zuerst.
 * Die Gewichte sind nach Werten von Bevel geschätzt, das nur seine Teile nennt: HRV, Ruhepuls und Schlaf stehen 58 zu 24 zu 18. Schlaf zählt etwas mehr als dort, damit eine sehr kurze Nacht spürbar bleibt. Atmung, Temperatur und Sauerstoff können nur abziehen,
 * denn eine übliche Temperatur macht niemanden erholter als sonst. Die Belastung gestern zählt nicht selbst, sie wirkt über HRV, Ruhepuls und Schlafbedarf.
 */
export function recovery(tonight: NightStats, earlier: NightStats[], sleep: { score: number; /** Schlafwerte der Nächte davor. */ earlier: number[] }): Recovery {
  const valid = earlier.filter((n) => n.valid), list: Contributor[] = [];
  const add = (factor: Factor, weight: number, value: number, usual: number | null, score: number) => list.push({ factor, weight, value, usual, score: clamp(score, 0, 100) });
  const nums = (from: NightStats[], pick: (n: NightStats) => number | null) => from.flatMap((n) => pick(n) ?? []);
  const nights = valid.length;

  if (tonight.valid) {
    // Die Reihe mit Schwerpunkt Tiefschlaf gilt, sobald sie selbst ein Übliches hat. Beide Reihen werden nie gemischt.
    const shown = baseline(nums(valid, (n) => n.hrv && Math.log(n.hrv)), HRV_LEAST), deep = tonight.hrvDeep ? baseline(nums(valid, (n) => (n.hrvDeep ? Math.log(n.hrvDeep) : null)), HRV_LEAST) : null;
    const hrv = deep ?? shown, pick = (n: NightStats) => (deep ? n.hrvDeep : n.hrv) ?? null, now = pick(tonight);
    if (shown && hrv && now && tonight.hrv) {
      const z = (v: number) => (v - hrv.center) / hrv.spread;
      const since = tonight.night.end - 7 * 86400 + 7200;
      const week = nums([...valid.filter((n) => n.night.end > since), tonight], (n) => { const v = pick(n); return v ? Math.log(v) : null; });
      // Es zählt die letzte Nacht. Die Woche dämpft nur ein wenig, damit ein einzelner Messfehler nicht alles bestimmt.
      const mixed = week.length >= 3 ? 0.7 * z(Math.log(now)) + 0.3 * z(mean(week)!) : z(Math.log(now));
      add("hrv", 52, tonight.hrv, Math.exp(shown.center), toScore(mixed));
    }
    const rhr = baseline(nums(valid, (n) => n.rhr), RHR_LEAST);
    if (rhr && tonight.rhr) add("rhr", 22, tonight.rhr, rhr.center, toScore((rhr.center - tonight.rhr) / rhr.spread));
  }
  // Ohne HRV gibt es keinen Wert, sonst wären die Tage untereinander nicht vergleichbar.
  const core = list.some((c) => c.factor === "hrv");
  // Zur Hälfte zählt der Vergleich mit den eigenen Nächten, zur Hälfte der Schlafwert selbst: Wer immer zu kurz schläft, ist deshalb nicht erholt.
  const own = baseline(sleep.earlier, 8), fixed = (sleep.score - 73) / 17;
  add("sleep", 16, sleep.score, own && own.center, toScore(own ? 0.5 * fixed + 0.5 * ((sleep.score - own.center) / own.spread) : fixed));
  for (const [factor, weight, floor] of [["temperature", 4, 0.15], ["breath", 4, 0.5]] as const) {
    const base = baseline(nums(earlier, (n) => n[factor]), floor), v = tonight[factor];
    // Eine Änderung zählt in beide Richtungen, aber sanfter als HRV und Puls: Ein warmes Zimmer soll eine gute Nacht nicht verderben.
    if (base && v !== null) add(factor, weight, v, base.center, toMalus(-Math.max(0, deadZone(Math.abs(v - base.center) / base.spread))));
  }
  const oxygen = baseline(nums(earlier, (n) => n.spo2), 0.5);
  if (oxygen && tonight.spo2 !== null) add("spo2", 2, tonight.spo2, oxygen.center, NORMAL - 25 * Math.max(0, oxygen.center - tonight.spo2 - 1));

  if (!core) return { score: null, contributors: list, nights };
  let score = clamp(NORMAL + list.reduce((n, c) => n + pointsOf(c, list), 0), 0, 100);
  // Ein sehr auffälliges Körpersignal soll ein guter Schlafwert nicht verdecken, und eine sehr schlechte Nacht nicht eine gute HRV.
  for (const c of list) score = Math.min(score, roofOf(c));
  return { score: Math.round(score), contributors: list, nights };
}

/** Ab so vielen Nächten rechnet Pulswerk den Schlafbedarf selbst aus. */
export const NEED_NIGHTS = 30;
const knowsNeed = (nights: NightStats[], p: Pick<Profile, "sleepFixed">) => !p.sleepFixed && nights.length >= NEED_NIGHTS;
/**
 * Der eigene Schlafbedarf in Minuten. Wer ausschlafen kann, schläft so lange, wie der Körper braucht, an vollen Tagen klingelt vorher der Wecker.
 * Darum gilt die Dauer, die von den letzten 60 Nächten nur jede vierte übertrifft, in den Grenzen der Empfehlung von 7 bis 9 Stunden. Vorher oder abgeschaltet gilt das Schlafziel.
 */
export function ownNeed(nights: NightStats[], p: Pick<Profile, "sleepGoal" | "sleepFixed">): number {
  const last = nights.slice(-60);
  if (!knowsNeed(nights, p)) return p.sleepGoal;
  const v = last.map((n) => n.asleep + (n.nap ?? 0)).sort((a, b) => a - b);
  return clamp(Math.round(v[Math.floor(0.75 * (v.length - 1))] / 5) * 5, 420, 540);
}

/** Wie viele Minuten je Nacht im Schnitt zum Ziel fehlen, jüngere Nächte zählen mehr. */
export function shortfall(nights: NightStats[], goal: number): number | null {
  const last = nights.at(-1);
  if (!last) return null;
  let sum = 0, weights = 0, n = 0;
  for (const s of nights) {
    const age = Math.round((last.night.end - s.night.end) / 86400);
    if (age > 13) continue;
    const w = 0.906 ** age;
    sum += Math.max(-120, goal - s.asleep - (s.nap ?? 0)) * w; weights += w; n++;
  }
  return n >= NIGHTS_NEEDED ? Math.max(0, sum / weights) : null;
}

/** Was ein belastender Tag an Schlaf zusätzlich kostet, in Minuten: bei Belastung 10 rund 9, bei 15 rund 33, ganz oben gut eine Stunde. Die Kurve ist aus zwei WHOOP-Exporten mit gut 120 Nächten abgelesen. */
export const strainNeed = (strain: number) => Math.round(1.33 * Math.max(0, strain - 6.5) ** 1.5);
export type Need = { goal: number; debt: number; strain: number; /** Schon am Tag geschlafen, wird abgezogen. */ nap: number; total: number; /** Der Grundbedarf ist aus eigenen Nächten berechnet, nicht das Schlafziel. */ own?: boolean };
/** Eigener Bedarf, dazu die Hälfte dessen, was zuletzt im Schnitt fehlte (höchstens eine Stunde), dazu die Belastung des Tages davor, ohne den Schlaf am Tag (höchstens 90 Minuten). */
export function sleepNeed(earlier: NightStats[], goal: number, strain = 0, nap = 0): Need {
  const debt = Math.min(60, Math.round((shortfall(earlier, goal) ?? 0) / 2)), extra = strainNeed(strain), slept = Math.min(90, nap);
  return { goal, debt, strain: extra, nap: slept, total: goal + debt + extra - slept };
}

export type Tonight = { bed: number; wake: number; usualWake: number; need: Need; /** Schlaf, der bei dieser Bettzeit herauskommt. */ asleep: number; /** So viele Minuten läge die Bettzeit für den ganzen Bedarf noch früher. */ later: number };
/** Weiter rückt die Bettzeit an einem Abend nicht. Wer sonst um elf schläft, liegt um neun nur wach. */
export const BED_STEP = 30;
const half = (m: number) => ((((m + 720) % 1440) + 1440) % 1440) - 720;
/** Wann du ins Bett solltest. Zeiten in Minuten ab Mitternacht. `share` sagt, wie viel des Bedarfs du decken willst, `wake` ersetzt die übliche Aufstehzeit, `nap` ist Schlaf am Tag. */
export function tonight(nights: NightStats[], goal: number, strain = 0, wake: number | null = null, share = 1, nap = 0): Tonight | null {
  const last = nights.slice(-14);
  if (last.length < 3) return null;
  const usualWake = Math.round(median(last.map((n) => { const d = local(n.night.end); return d.getHours() * 60 + d.getMinutes(); })) / 5) * 5, up = wake ?? usualWake;
  const lying = Math.max(0, mean(last.map((n) => n.night.end - n.night.start))! / 60 - mean(last.map((n) => n.asleep))!), need = sleepNeed(nights, goal, strain, nap), wanted = Math.round(need.total * share);
  const five = (v: number) => Math.round(v / 5) * 5, best = five(up - wanted - lying), usual = median(nights.slice(-7).map((n) => bedSpan(n.night)[0])) + 720;
  // Früher als üblich geht es nur in kleinen Schritten, die nächsten Abende holen den Rest auf.
  const shift = half(best - usual), later = Math.max(0, five(-shift - BED_STEP)), bed = best + later;
  return { wake: up, usualWake, need, asleep: wanted - later, bed: ((bed % 1440) + 1440) % 1440, later };
}

/** Der Schlafplan für die Nacht nach `key`, überall derselbe. */
export const sleepPlan = (days: Map<DayKey, Day>, p: Profile, journal: Journal, key: DayKey, share = 1) => { const nights = [...days.values()].flatMap((d) => d.sleep ?? []), plan = tonight(nights, ownNeed(nights, p), days.get(key)?.strain ?? 0, p.wake, share, napOf(journal[key])); return plan && { ...plan, need: { ...plan.need, own: knowsNeed(nights, p) } }; };

// ---------- Üblicher Bereich ----------

export type VitalId = "hrv" | "rhr" | "breath" | "spo2" | "temperature";
export type VitalState = "gut" | "rand" | "auffällig";
export type Vital = { id: VitalId; value: number | null; range: readonly [number, number] | null; state: VitalState | null };
const FLOOR: Record<VitalId, number> = { hrv: 3, rhr: 2, breath: 0.5, spo2: 0.5, temperature: 0.15 };
/**
 * Die eine Regel der App, ob ein Nachtwert normal ist. Vergleicht mit den 60 Tagen davor: bis zu einer Streuung neben dem Üblichen ist alles gut,
 * bis zur doppelten liegt der Wert am Rand der normalen Spanne, darüber ist er auffällig. Eine höhere HRV, ein niedrigerer Ruhepuls und mehr Sauerstoff sind immer gut.
 */
export function vitals(night: NightStats | null, earlier: NightStats[]): Vital[] {
  return (Object.keys(FLOOR) as VitalId[]).map((id) => {
    const base = baseline(earlier.flatMap((n) => n[id] ?? []), FLOOR[id]), value = night && night[id];
    if (!base) return { id, value, range: null, state: null };
    const range = [base.center - 2 * base.spread, base.center + 2 * base.spread] as const;
    if (value === null) return { id, value, range, state: null };
    const z = (value - base.center) / base.spread, bad = id === "rhr" ? z : id === "hrv" || id === "spo2" ? -z : Math.abs(z);
    return { id, value, range, state: bad > 2 ? "auffällig" : bad > 1 ? "rand" : "gut" };
  });
}

// ---------- Stress ----------

export type StressBand = "niedrig" | "mittel" | "hoch";
export const stressBand = (v: number): StressBand => (v < 1 ? "niedrig" : v < 2 ? "mittel" : "hoch");
export type Stress = { points: (number | null)[]; now: { value: number; time: number } | null; minutes: Record<StressBand, number>; total: number; /** Schnitt aller Minuten. */ average: number | null };
/** Stress eines Tages von 0 bis 3, je zehn Minuten. Training und die 20 Minuten danach zählen nicht, dort sagt der Wert nichts aus. */
export function stressOf(day: { start: number; end: number }, data: Data): Stress {
  const old = stresses.get(day);
  if (old && old.minutes === data.minutes && old.workouts === data.workouts) return old.value;
  const value = measureStress(day, data);
  stresses.set(day, { minutes: data.minutes, workouts: data.workouts, value });
  return value;
}
/** Mehrere Karten und Seiten brauchen denselben Tag. */
const stresses = new WeakMap<object, Pick<Data, "minutes" | "workouts"> & { value: Stress }>();
function measureStress(day: { start: number; end: number }, data: Data): Stress {
  const busy = data.workouts.filter((w) => w.end + 1200 > day.start && w.start < day.end), minutes = { niedrig: 0, mittel: 0, hoch: 0 };
  const points: (number | null)[] = [];
  let now: Stress["now"] = null, total = 0, sum = 0;
  for (let t = day.start; t < day.end; t += 600) {
    const v: number[] = [];
    for (let s = t; s < t + 600; s += 60) {
      const x = data.minutes.stress(s);
      if (x === null || busy.some((w) => s >= w.start && s < w.end + 1200)) continue;
      const scaled = (x * 3) / 100;
      v.push(scaled); sum += scaled; minutes[stressBand(scaled)]++; total++;
      now = { value: scaled, time: s };
    }
    points.push(mean(v));
  }
  const latest = points.filter((p) => p !== null).at(-1);
  return { points, now: now && latest != null ? { value: latest, time: now.time } : null, minutes, total, average: total ? sum / total : null };
}

// ---------- Wochenplan ----------

/** Montag bis Sonntag der Woche, in der `day` liegt. */
export function weekOf(day: DayKey): DayKey[] {
  const monday = weekdayOf(day);
  return Array.from({ length: 7 }, (_, i) => shiftDay(day, i - monday));
}
/** Ohne eigenes Wochenziel für den Schlaf gilt der Schlafbedarf, wie er zuletzt berechnet wurde. */
export const goalsOf = (p: Profile, days: Map<DayKey, Day>) => ({ ...p.plan, sleep: p.plan.sleep ?? [...days.values()].at(-1)?.needs.goal ?? p.sleepGoal });
export function planProgress(days: Map<DayKey, Day>, day: DayKey, plan: Plan & { sleep: number }) {
  const week = weekOf(day).filter((k) => k <= day).flatMap((k) => days.get(k) ?? []);
  const parts = {
    steps: { done: week.filter((d) => (d.steps ?? 0) >= plan.steps).length, of: 7 },
    sleep: { done: week.filter((d) => (d.sleep?.asleep ?? 0) >= plan.sleep).length, of: 7 },
    zone: { done: Math.round(week.reduce((n, d) => n + d.zones[2] + d.zones[3], 0)), of: plan.zone },
    strength: { done: week.reduce((n, d) => n + d.workouts.filter((w) => w.workout.sport === "strength").length, 0), of: plan.strength },
  };
  return { parts, share: mean(Object.values(parts).map((p) => Math.min(1, p.done / p.of)))! };
}

// ---------- Belastung ----------

export type WorkoutStats = {
  active: number; /** Sekunden in Bewegung für Tempo und Schnitt. Mit FIT-Datei die Fahrzeit des Radcomputers. */ moving: number; hr: (number | null)[]; average: number | null; peak: number | null; load: number; strain: number | null;
  zones: number[]; /** Die Zonenzeiten hat der Strap selbst gezählt. */ zonesFromStrap: boolean; /** Anteil von Zone 4 und 5 an dem, was der Puls zur Belastung beiträgt. */ hard: number | null; kcal: number | null; source: "live" | "minuten" | null; cooldown: Cooldown | null;
  /** Vom verbundenen Rad. */ ride: RideStats | null;
};

/** Puls aus der Aufzeichnung in gleich langen Abschnitten, fein genug für die Breite einer Kurve. Fehlt eine ganze Minute, gilt der Minutenwert des Straps. */
export function pulseCurve(w: Workout, perMinute: (number | null)[]): { step: number; values: (number | null)[] } {
  if (!w.hr.length) return { step: 60, values: perMinute };
  const gaps = w.hr.slice(1).map(([t], i) => t - w.hr[i][0]).sort((a, b) => a - b), usual = gaps[Math.floor(gaps.length / 2)] ?? 1;
  const step = Math.min(60, Math.max(5, Math.ceil((w.end - w.start) / 300), Math.ceil(usual * 2))), count = Math.max(1, Math.ceil((w.end - w.start) / step));
  const sums = new Array<number>(count).fill(0), ns = new Array<number>(count).fill(0), seen = new Set<number>();
  for (const [t, v] of w.hr) {
    const i = Math.floor((t - w.start) / step);
    if (i >= 0 && i < count) { sums[i] += v; ns[i]++; seen.add(Math.floor((t - w.start) / 60)); }
  }
  return { step, values: sums.map((s, i) => { const m = Math.floor((i * step) / 60); return ns[i] ? s / ns[i] : seen.has(m) ? null : perMinute[m] ?? null; }) };
}

/** Wie viele Sekunden der Puls auf welchem Wert lag. Jede Messung gilt bis zur nächsten, ohne Pausen. Fehlt länger als eine Minute etwas, zählen dort die Minutenwerte des Straps. */
export function pulseTime(w: Workout, minutes: Minutes): Map<number, number> {
  const held = new Map<number, number>();
  const add = (from: number, to: number, v: number) => { const time = to - from - pausedSeconds(from, to, w.pauses); if (time > 0) held.set(v, (held.get(v) ?? 0) + time); };
  const coarse = (from: number, to: number) => { for (let t = Math.floor(from / 60) * 60; t < to; t += 60) { const v = minutes.hr(t); if (v !== null) add(Math.max(from, t), Math.min(to, t + 60), v); } };
  const fine = w.hr.filter(([t]) => t >= w.start && t < w.end);
  if (!fine.length) { coarse(w.start, w.end); return held; }
  if (fine[0][0] - w.start <= 60) add(w.start, fine[0][0], fine[0][1]); else coarse(w.start, fine[0][0]);
  fine.forEach(([t, v], i) => {
    const next = fine[i + 1]?.[0] ?? w.end;
    if (next - t <= 60) add(t, next, v); else { add(t, t + 1, v); coarse(t + 1, next); }
  });
  return held;
}

/** Minuten je Zone, wie der Strap sie gezählt hat. Null, wenn seine Grenzen andere sind oder seine Zahlen nicht zur eigenen Rechnung passen. */
export function strapZones(w: Workout, bounds: number[], own: number[]): number[] | null {
  const z = w.strap?.zones, seconds = z?.seconds;
  if (!Array.isArray(z?.limits) || !Array.isArray(seconds) || (seconds.length !== 5 && seconds.length !== 6)) return null;
  // Der Strap nennt entweder den ersten Wert einer Zone oder den letzten der Zone darunter.
  if (!bounds.slice(1).every((b) => z.limits.includes(b)) && !bounds.slice(1).every((b) => z.limits.includes(b - 1))) return null;
  const list = (seconds.length === 6 ? seconds : [own[0] * 60, ...seconds]).map((s) => s / 60), room = Math.max(1, own.reduce((a, b) => a + b, 0) * 0.03);
  return list.every((v, i) => Math.abs(v - own[i]) <= room) ? list : null;
}

/** Ab so vielen Minuten in Zone 3 oder höher sagt die Pulserholung etwas aus. Nach einem Spaziergang misst sie nur den Alltag. */
const HARD_ENOUGH = 5;

/** Puls je Minute: zuerst aus der Aufzeichnung, sonst aus den Minutenwerten des Straps. Zonen und Belastung zählen jede einzelne Messung. */
export function workoutStats(w: Workout, minutes: Minutes, p: Profile, rest: number, next?: number): WorkoutStats {
  const max = maxHr(p), bounds = zoneBounds(p), count = Math.max(1, Math.ceil((w.end - w.start) / 60));
  const sums = new Array<number>(count).fill(0), ns = new Array<number>(count).fill(0);
  for (const [t, v] of w.hr) {
    const i = Math.floor((t - w.start) / 60);
    if (i >= 0 && i < count) { sums[i] += v; ns[i]++; }
  }
  const hr = sums.map((s, i) => (ns[i] ? s / ns[i] : minutes.hr(w.start + i * 60)));
  const zones = [0, 0, 0, 0, 0, 0], held = pulseTime(w, minutes);
  let load = 0, hard = 0, kcal = 0, weighted = 0, covered = 0;
  held.forEach((time, v) => {
    const share = time / 60;
    const effort = trimp(reserve(v, rest, max), p.sex) * share, zone = zoneOf(v, bounds);
    load += effort;
    if (zone >= 4) hard += effort;
    zones[zone] += share;
    weighted += v * share; covered += share;
    kcal += Math.max(0, energy(v, p) ?? 0) * share;
  });
  const ride = rideStats(w.fit ? { ...w, start: w.fit.start, end: w.fit.end, pauses: w.fit.pauses } : w), counted = strapZones(w, bounds, zones);
  const active = w.strap?.active ?? Math.max(0, w.end - w.start - pausedSeconds(w.start, w.end, w.pauses));
  const values = w.hr.length ? w.hr.map((x) => x[1]) : hr.flatMap((v) => v ?? []);
  const hardShare = load > 0 ? hard / load : null;
  if (covered) load += muscleLoad(w.sport, active);
  return {
    active, moving: w.fit?.active ?? active, hr, load, ride, zones: counted ?? zones, zonesFromStrap: counted !== null, hard: hardShare, average: covered ? Math.round(weighted / covered) : null, peak: values.length ? Math.round(values.reduce((a, b) => Math.max(a, b))) : null,
    strain: covered ? strainOf(load) : null, kcal: w.strap?.kcal ?? ride?.kcal ?? (covered && energy(120, p) !== null ? Math.round(kcal) : null),
    source: w.hr.length ? "live" : covered ? "minuten" : null, cooldown: (counted ?? zones).slice(3).reduce((a, b) => a + b, 0) >= HARD_ENOUGH ? cooldown(w, minutes, rest, max, next) : null,
  };
}

/** Kalorien je Minute aus dem Puls nach Keytel 2005. Ohne Alter und Gewicht gibt es keinen Wert. */
function energy(hr: number, p: Profile): number | null {
  if (!p.age || !p.weight) return null;
  const m = (-55.0969 + 0.6309 * hr + 0.1988 * p.weight + 0.2017 * p.age) / 4.184, w = (-20.4022 + 0.4472 * hr - 0.1263 * p.weight + 0.074 * p.age) / 4.184;
  return p.sex === "m" ? m : p.sex === "w" ? w : (m + w) / 2;
}

export type Day = {
  /** VO₂max, die der Strap nach einer Aktivität an diesem Tag nennt. */ vo2max: number | null;
  /** Letzte Einzelmessung des Sauerstoffs an diesem Tag, wie Zepp sie groß zeigt. */ oxygen: { time: number; value: number } | null;
  key: DayKey; start: number; end: number; /** Minuten mit gemessenem Puls. */ seen: number; sleep: NightStats | null; /** Wie gleichmäßig die Schlafzeiten sind, in Prozent. */ rhythm: number | null; /** Um so viel Prozent liegt der Puls im Schlaf unter dem üblichen am Tag. */ dip: number | null; /** Anteile der Nacht mit niedrigem, mittlerem und hohem Stress, zusammen 100. */ nightStress: Record<StressBand, number> | null; /** Punkte von 0 bis 100 für Dauer und Güte. */ sleepScore: number | null; /** Schlafbedarf in Minuten und wie viel Prozent davon erreicht sind. */ need: number; /** Der Bedarf nach Gründen. */ needs: Need; covered: number | null; /** Erholungswert des Straps zum Vergleich. */ strapScore: number | null; shortfall: number | null; recovery: Recovery | null;
  /** Krank, verletzt oder Auszeit. Fehlt er, ist die Person aktiv. */ status?: StatusKind;
  load: number; strain: number | null; steps: number | null; /** Geschätzter Gesamtverbrauch, am laufenden Tag bis jetzt. */ kcal: number | null; zones: number[]; workouts: { workout: Workout; stats: WorkoutStats }[];
  /** Vom Strap erkannt, aber kurz und locker. Zählt voll zu Belastung und Verbrauch, nicht als Training. */ small: { workout: Workout; stats: WorkoutStats }[];
};
/** Was der Strap nebenbei erkennt: unter 15 Minuten und locker. Kurz und hart bleibt ein Training. */
const isSmall = (w: Workout, s: WorkoutStats) => untouched(w) && s.active < 900 && (s.strain ?? 0) < 2 && s.zones[4] + s.zones[5] < 2;

/** Grundumsatz in kcal je Minute nach Schofield, er kommt ohne Körpergröße aus. */
export function restingEnergy(p: Profile): number | null {
  if (!p.age || !p.weight) return null;
  const at = p.age < 18 ? 0 : p.age < 30 ? 1 : p.age < 60 ? 2 : 3, of = ([slope, base]: number[]) => slope * p.weight! + base;
  const m = of([[17.686, 658.2], [15.057, 692.2], [11.472, 873.1], [11.711, 587.7]][at]), w = of([[13.384, 692.6], [14.818, 486.6], [8.126, 845.6], [9.082, 658.5]][at]);
  return (p.sex === "m" ? m : p.sex === "w" ? w : (m + w) / 2) / 1440;
}
/** Gehen kostet rund 0,5 kcal je Kilo und Kilometer über der Ruhe, bei etwa 1400 Schritten je Kilometer. */
const STEP_COST = 0.5 / 1400;

/** Eine verbundene Aktivität ohne ihre Pausen. Die gehören zum Alltag. */
function awakeSpans({ start, end, pauses }: Workout) {
  const out: { start: number; end: number }[] = [];
  let from = start;
  for (const [a, b] of [...pauses].sort((x, y) => x[0] - y[0])) { if (a > from) out.push({ start: from, end: a }); from = Math.max(from, b); }
  return end > from ? [...out, { start: from, end }] : out;
}
/** Belastung des Tages: alle Trainingsminuten, dazu Alltag, wenn der Puls bei Bewegung oder über längere Zeit erhöht ist. */
function everyday(day: { start: number; end: number }, data: Data, p: Profile, rest: number) {
  const max = maxHr(p), bounds = zoneBounds(p), zones = [0, 0, 0, 0, 0, 0];
  const n = Math.round((day.end - day.start) / 60);
  const asleep = data.nights.filter((x) => x.end > day.start && x.start < day.end), found = data.workouts.filter((w) => w.end > day.start && w.start < day.end), busy = found.flatMap((w) => (w.parts ? awakeSpans(w) : [w]));
  /** Anteil der Minute außerhalb von Aktivitäten. */
  const free = (t: number) => !busy.length ? 1 : Math.max(0, 1 - busy.reduce((k, w) => k + Math.max(0, Math.min(t + 60, w.end) - Math.max(t, w.start)), 0) / 60);
  // Nach einer Aktivität misst der Strap noch einige Minuten jede Sekunde weiter.
  const after = new Map<number, number[]>();
  for (const w of found) for (const [t, v] of w.after ?? []) { const i = Math.floor((t - day.start) / 60); after.set(i, [...(after.get(i) ?? []), v]); }
  const x = new Array<number>(n).fill(-1), pass = new Array<boolean>(n).fill(false);
  let steps = 0, seen = 0;
  for (let i = 0; i < n; i++) {
    const t = day.start + i * 60, hr = data.minutes.hr(t), s = data.minutes.steps(t);
    steps += s;
    if (hr === null) continue;
    seen++;
    if (asleep.some((a) => t >= a.start && t < a.end) || !free(t)) continue;
    x[i] = reserve(hr, rest, max);
    pass[i] = s >= 1 && (x[i] >= 0.35 || (s >= 60 && x[i] >= 0.2));
  }
  const counts = pass.map((ok, i) => ok && 1 + Number(!!pass[i - 1]) + Number(!!pass[i - 2]) + Number(!!pass[i - 3]) + Number(!!pass[i - 4]) >= 3);
  // Zehn Minuten am Stück erhöht zählen auch ohne Schritte, etwa beim Radfahren ohne Aufzeichnung.
  for (let i = 0, run = 0; i <= n; i++) {
    if (i < n && x[i] >= 0.3) { run++; continue; }
    if (run >= 10) counts.fill(true, i - run, i);
    run = 0;
  }
  // Verbrauch über dem Grundumsatz, je Minute der größere Wert aus Schritten und erhöhtem Puls.
  const idle = restingEnergy(p) ?? 0;
  let extra = 0;
  for (let i = 0; i < n; i++) {
    const t = day.start + i * 60, hr = counts[i] ? data.minutes.hr(t) : null;
    extra += free(t) * Math.max(data.minutes.steps(t) * STEP_COST * (p.weight ?? 0), hr === null ? 0 : (energy(hr, p) ?? 0) - idle);
  }
  let load = 0;
  counts.forEach((ok, i) => {
    if (!ok) return;
    const share = free(day.start + i * 60), list = after.get(i) ?? [data.minutes.hr(day.start + i * 60)!];
    for (const v of list) { load += (trimp(reserve(v, rest, max), p.sex) * share) / list.length; zones[zoneOf(v, bounds)] += share / list.length; }
  });
  return { load, zones, steps: seen || steps ? steps : null, seen, extra };
}

/** Findet die Einzelwerte eines Zeitraums, ohne für jede Nacht alle durchzusehen. Die Reihenfolge je Art bleibt. */
function samplesBetween(list: Sample[]) {
  const byDay = new Map<number, Sample[]>();
  for (const s of list) { const d = Math.floor(s.time / 86400), old = byDay.get(d); if (old) old.push(s); else byDay.set(d, [s]); }
  return (from: number, to: number) => { const out: Sample[] = []; for (let d = Math.floor(from / 86400); d <= Math.floor(to / 86400); d++) for (const s of byDay.get(d) ?? []) if (s.time >= from && s.time <= to) out.push(s); return out; };
}

/** Tageswerte des Straps. Mit `nights` nur, wenn sie für eine der letzten drei Nächte und mindestens drei insgesamt vorliegen. */
function series(data: Data, kind: Sample["kind"], nights: DayKey[]): Map<DayKey, number> | undefined {
  // Zwei Stunden Spielraum: Die Nachtwerte stehen auf Mitternacht.
  const map = new Map(data.samples.filter((s) => s.kind === kind).sort((a, b) => a.time - b.time).map((s) => [dayKey(s.time + (kind === "dayRhr" ? 0 : 7200)), s.value]));
  return nights.length && (nights.filter((k) => map.has(k)).length < 3 || !nights.slice(-3).some((k) => map.has(k))) ? undefined : map;
}

/** Ruhepuls am Tag aus den letzten 14 Nächten. Wach liegt er etwas höher als in der ruhigsten halben Stunde der Nacht. */
export function restingOf(nights: NightStats[]) {
  const v = nights.slice(-14).flatMap((s) => s.rhr ?? []);
  return v.length ? median(v) + 3 : 60;
}

/** Wertet alles aus, vom ersten Tag mit Daten bis heute. */
export function buildDays(data: Data, p: Profile, now = Date.now() / 1000): Map<DayKey, Day> {
  const out = new Map<DayKey, Day>();
  const today = dayKey(now);
  const firsts = [data.nights[0]?.end, data.workouts.at(-1)?.start, ...[...data.minutes.chunks.keys()].map((d) => d * 86400 + 43200)].filter((v): v is number => v !== undefined);
  let key = firsts.length ? dayKey(firsts.reduce((a, b) => Math.min(a, b))) : today;
  if (key > today) key = today;

  const keys = data.nights.map((n) => dayKey(n.end)), scores = series(data, "strapScore", []), rhr = series(data, "strapRhr", keys) ?? series(data, "dayRhr", keys), hrv = series(data, "strapHrv", keys), between = samplesBetween(data.samples);
  const stats = data.nights.map((n, i) => nightStats(n, data.minutes, between(n.start, n.end), { rhr: rhr && (rhr.get(keys[i]) ?? null), hrv: hrv && (hrv.get(keys[i]) ?? null) })).filter((s) => s.asleep > 0 && s.worn);
  // Schlaf am Tag gehört zur Nacht danach.
  for (const s of stats) { const nap = napOf(data.journal[shiftDay(dayKey(s.night.end), -1)]); if (nap) s.nap = nap; }
  const tense = stats.map((s) => nightStressOf(s, data.minutes));
  const pulses = stats.map((s, i) => dayNightPulse(s, stats[i - 1]?.night.end ?? null, data.minutes, data.workouts));
  const byDay = new Map(stats.map((s, i) => [dayKey(s.night.end), i]));

  const loads: { key: DayKey; load: number }[] = [], slept: { end: number; score: number }[] = [], idle = restingEnergy(p);
  let known = 0;
  for (; key <= today; key = shiftDay(key, 1)) {
    const start = dayStart(key), end = dayStart(key, 1);
    const latest = (kind: Sample["kind"]) => between(start, Math.min(now, end - 1)).reduce<Day["oxygen"]>((n, s) => (s.kind === kind && s.time >= (n?.time ?? 0) ? { time: s.time, value: s.value } : n), null);
    while (known < stats.length && stats[known].night.end < end) known++;
    // Jeder Tag rechnet mit dem, was bis dahin galt. Spätere Nächte und ein neuer Höchstpuls ändern ihn nicht mehr.
    const own = profileAt(p, key), rest = restingOf(stats.slice(Math.max(0, known - 14), known)), base = everyday({ start, end }, data, own, rest);
    const all = data.workouts.filter((w) => w.start >= start && w.start < end).map((workout) => ({ workout, stats: workoutStats(workout, data.minutes, own, rest, data.workouts.reduce((n, o) => (o.start >= workout.end ? Math.min(n, o.start) : n), Infinity)) }));
    const workouts = all.filter((w) => !isSmall(w.workout, w.stats)), small = all.filter((w) => isSmall(w.workout, w.stats));
    const load = base.load + all.reduce((n, w) => n + w.stats.load, 0);
    // Ohne genug Puls fehlt ein Teil des Tages, dann bleibt der Verbrauch offen.
    const worn = base.seen >= (key === today ? 1 : 480), kcal = idle === null || !worn ? null : Math.round((Math.min(now, end) - start) / 60 * idle + base.extra + all.reduce((n, w) => n + Math.max(0, (w.stats.kcal ?? 0) - (w.stats.active / 60) * idle), 0));
    // Kurz getragen heißt nicht ruhig: Unter acht Stunden Puls bleibt die Belastung offen, statt mit 0 in den Schnitt zu gehen. Heute zählt, was da ist.
    const measured = base.seen >= (key === today ? 1 : 480) || all.some((w) => w.stats.strain !== null), few = !measured && !all.length && (base.steps ?? 0) < 1000;
    const i = byDay.get(key), sleep = i === undefined ? null : stats[i], earlier = i === undefined ? [] : stats.slice(0, i);
    const before = shiftDay(key, -1), yesterday = loads.at(-1)?.key === before ? loads.at(-1)!.load : null;
    const nights = i === undefined ? stats.slice(0, known) : earlier, goal = ownNeed(nights, p), needs = { ...sleepNeed(earlier, goal, yesterday === null ? 0 : strainOf(yesterday), sleep?.nap), own: knowsNeed(nights, p) }, need = needs.total;
    const rhythm = sleep && sleepRhythm(sleep, earlier), stress = sleep && nightStress(tense[i!]), dip = sleep && pulseDip(pulses.slice(0, i! + 1)), score = sleep && sleepScore(sleepInput(sleep, { need, dip, rhythm }));
    out.set(key, {
      key, start, end, sleep, rhythm, dip, nightStress: stress, sleepScore: score,
      need, needs, covered: sleep && Math.round((sleep.asleep / need) * 100), strapScore: scores?.get(key) ?? null,
      shortfall: sleep && shortfall([...earlier, sleep], goal),
      recovery: sleep && recovery(sleep, earlier.filter((n) => sleep.night.end - n.night.end < 61 * 86400), { score: score!, earlier: slept.filter((n) => sleep.night.end - n.end < 61 * 86400).map((n) => n.score) }),
      status: statusOn(p.status, key)?.kind, oxygen: latest("oxygen"), vo2max: latest("vo2max")?.value ?? null,
      load, strain: measured ? strainOf(load) : null, steps: few ? null : base.steps, kcal, seen: base.seen, zones: base.zones.map((z, k) => z + all.reduce((n, w) => n + w.stats.zones[k], 0)), workouts, small,
    });
    if (sleep) slept.push({ end: sleep.night.end, score: score! });
    // Tage ohne ausreichend Puls sagen nichts über das Übliche aus.
    if (base.seen >= 480 || all.length) loads.push({ key, load });
  }
  return out;
}

const BANDS: Record<Band, readonly [number, number]> = { gut: [14, 18], mittel: [10, 14], niedrig: [4, 10] };
/** Ziel als Vielfaches der üblichen Tageslast, dazu die Grenzen, in denen Unter- und Obergrenze bleiben. */
const PULL: Record<Band, { times: readonly [number, number]; low: readonly [number, number]; high: readonly [number, number] }> = {
  gut: { times: [1.1, 1.9], low: [7, 14], high: [10, 18] }, mittel: { times: [0.6, 1.1], low: [4, 10], high: [7, 14] }, niedrig: { times: [0.2, 0.6], low: [0, 4], high: [4, 10] },
};
/** Bei dieser Erholung gelten die Werte eines Bereichs genau. */
const MIDDLE: Record<Band, number> = { niedrig: 15, mittel: 50, gut: 85 };
/** So viele der letzten 28 Tage braucht es, bevor das Ziel den eigenen Wochen folgt. */
export const TARGET_DAYS = 14;
/**
 * Vorschlag für den Tag. Eine Orientierung, kein Trainingsplan. Der genaue Erholungswert führt, nicht nur seine Farbe: Zwischen den Mitten der drei Bereiche geht das Ziel gleitend über.
 * Zur Hälfte zählt das feste Ziel zu dieser Erholung, zur Hälfte die eigene mittlere Last der letzten vier Wochen, Ruhetage eingerechnet.
 * Waren die beiden Tage davor deutlich härter als sonst, zählt die Erholung um bis zu zehn Punkte niedriger. Mehr Einfluss haben sie nicht, denn ihre Wirkung steckt schon in HRV und Ruhepuls.
 */
export function strainTarget(score: number, key: DayKey, days: Map<DayKey, Day>): readonly [number, number] {
  const loads: number[] = [], near: number[] = [];
  for (let i = 1; i <= 28; i++) { const d = days.get(shiftDay(key, -i)); if (d && d.strain !== null && (d.seen >= 480 || d.workouts.length)) { loads.push(d.load); if (i <= 2) near.push(d.load); } }
  const usual = loads.length < TARGET_DAYS ? null : mean(loads)!, tired = usual && near.length ? clamp((mean(near)! / usual - 1.3) * 15, 0, 10) : 0;
  const at = clamp(score - tired, MIDDLE.niedrig, MIDDLE.gut), [from, to]: [Band, Band] = at < MIDDLE.mittel ? ["niedrig", "mittel"] : ["mittel", "gut"], share = (at - MIDDLE[from]) / (MIDDLE[to] - MIDDLE[from]);
  const between = (pick: (b: Band) => readonly [number, number]) => [0, 1].map((i) => pick(from)[i] + share * (pick(to)[i] - pick(from)[i])) as [number, number], fixed = between((b) => BANDS[b]);
  if (usual === null) return [Math.round(fixed[0]), Math.round(fixed[1])];
  const times = between((b) => PULL[b].times), own = [clamp(strainOf(usual * times[0]), ...between((b) => PULL[b].low)), clamp(strainOf(usual * times[1]), ...between((b) => PULL[b].high))], lo = Math.round((own[0] + fixed[0]) / 2);
  return [lo, Math.max(lo + 3, Math.round((own[1] + fixed[1]) / 2))];
}
