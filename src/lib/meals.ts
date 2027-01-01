import { answerOf, isBehavior, withAnswer } from "./behaviors";
import { addressOf, BRIDGE, loadLink, open } from "./bridge";
import type { Day } from "./metrics";
import type { Data, DayKey, Journal } from "./model";

/** Was Tagwaage zu einem Tag weiß. Ein Nein kommt nur für vollständig eingetragene Tage, Kalorien ebenso. */
type Answers = { yes: string[]; no: string[]; kcal?: number; /** Tagesziel dort. */ goal?: number };
export type Meals = Record<DayKey, Answers>;
const PLACE = "pulswerk.essen";

const ids = (v: unknown) => (Array.isArray(v) ? v.filter(isBehavior).slice(0, 60) : []), amount = (v: unknown) => (typeof v === "number" && v > 0 && v < 20_000 ? v : undefined);
/** Übernimmt nur, was hier als Frage bekannt ist. */
export function readMeals(raw: unknown): Meals {
  const { v, days } = (raw ?? {}) as { v?: unknown; days?: unknown };
  if (v !== 1 || typeof days !== "object" || !days) throw new Error("Unbekanntes Paket");
  return Object.fromEntries(Object.entries(days as Record<string, Partial<Answers> | null>).filter(([k, d]) => /^\d{4}-\d\d-\d\d$/.test(k) && d).slice(-120).map(([k, d]) => [k, { yes: ids(d!.yes), no: ids(d!.no), kcal: amount(d!.kcal), goal: amount(d!.goal) }]));
}

type Kept = { code: string; at: number; meals: Meals };
/** Die letzte Fassung bleibt für Zeiten ohne Netz. Sie gilt nur für die Kopplung, aus der sie stammt. */
export function loadMeals(): Kept | null {
  try { const k = JSON.parse(localStorage.getItem(PLACE) ?? "null") as Kept | null; return k && k.code === loadLink()?.code ? k : null; } catch { return null; }
}
let missed = false;
/** Der letzte Versuch, Essen zu holen, ist gescheitert. */
export const mealsMissed = () => missed;
/** Holt, was Tagwaage bereitgelegt hat. Liegt dort noch nichts, bleibt es bei der letzten Fassung. */
export async function fetchMeals(): Promise<Meals | null> {
  try { const meals = await load(); missed = false; return meals; } catch (e) { missed = true; throw e; }
}
async function load(): Promise<Meals | null> {
  const code = loadLink()?.code;
  if (!code) return null;
  const r = await fetch(BRIDGE + (await addressOf(code, "essen")), { cache: "no-store", signal: AbortSignal.timeout(15_000) });
  if (r.status === 404) return loadMeals()?.meals ?? null;
  if (!r.ok) throw new Error(`Zwischenspeicher antwortet mit ${r.status}`);
  const meals = readMeals(JSON.parse(await open(code, await r.arrayBuffer())));
  if (loadLink()?.code !== code) return null;
  localStorage.setItem(PLACE, JSON.stringify({ code, at: Date.now() / 1000, meals } satisfies Kept));
  return meals;
}

/** Bis zu diesem Abstand gelten Essen und Verbrauch als ausgeglichen, genauer ist die Schätzung nicht. */
const EVEN = 150;
/** Gegenstücke zu anderen Fragen. Sie zählen nur, wenn sie jemand verfolgt, sonst stünde dasselbe zweimal da. */
const TWINS = ["vegetarisch", "vegan", "lowcarb"];
/** Antworten je Tag in der Schreibweise des Tagebuchs. Defizit und Überschuss misst Pulswerk am eigenen Verbrauch, ohne ihn am Ziel aus Tagwaage. */
export function tagsOf(meals: Meals, days: Map<DayKey, Day>, tracked: string[]): Journal {
  return Object.fromEntries(Object.entries(meals).map(([key, { yes, no, kcal, goal }]) => {
    const spent = days.get(key)?.kcal ?? goal, over = kcal !== undefined && spent != null ? kcal - spent : null, use = (id: string) => !TWINS.includes(id) || tracked.includes(id);
    return [key, [...yes.filter(use), ...no.filter(use).map((id) => `!${id}`), ...(over === null ? [] : [over < -EVEN ? "defizit" : "!defizit", over > EVEN ? "ueberschuss" : "!ueberschuss"])]];
  }));
}

/** Ob Tagwaage zu dieser Frage wirklich etwas sagt. Die Regel für alte Einträge, nach der Fehlendes Nein heißt, gilt hier nicht. */
export const says = (auto: string[] | undefined, id: string) => !!auto && (auto.includes(id) || auto.includes(`!${id}`));
/**
 * Früher schrieb „Speichern“ die Antworten aus Tagwaage fest in das eigene Tagebuch, spätere Änderungen dort kamen nicht mehr an.
 * Löst sie wieder heraus: alles, was Tagwaage genauso beantwortet, und immer Defizit und Überschuss, denn die sind gemessen. Liefert nur geänderte Tage.
 */
export function loosen(journal: Journal, meals: Journal): Journal {
  return Object.fromEntries(Object.entries(meals).flatMap(([day, auto]) => {
    const own = journal[day], left = own?.some((t) => t[0] === "!") ? own.filter((t) => t === "!" || !(auto.includes(t) || /^!?(defizit|ueberschuss)$/.test(t))) : own;
    return own && left!.length < own.length ? [[day, left!.includes("!") ? left! : ["!", ...left!]]] : [];
  }));
}

/** Eigene Antworten gehen vor, Tagwaage füllt nur die Lücken. */
export const fill = (own: string[] | undefined, auto: string[] = []) => auto.reduce((tags, t) => { const id = t.replace(/^!/, ""); return answerOf(tags, id) === null ? withAnswer(tags, id, t === id) : tags; }, own);
/** Das Tagebuch, mit dem gerechnet wird. */
export const journalOf = ({ journal, meals = {} }: Pick<Data, "journal" | "meals">): Journal => Object.fromEntries([...new Set([...Object.keys(journal), ...Object.keys(meals)])].flatMap((k) => { const tags = fill(journal[k], meals[k]); return tags ? [[k, tags]] : []; }));
