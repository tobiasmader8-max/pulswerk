import type Anthropic from "@anthropic-ai/sdk";
import { useSyncExternalStore } from "react";
import { bodyAge } from "./age";
import { clock, hours, num } from "./format";
import { effects, habitName } from "./habits";
import { maxHr, strainTarget, tonight, zoneBounds, type Day } from "./metrics";
import { shiftDay, type Data, type DayKey, type Profile } from "./model";
import { GROUPS } from "./muscles";
import { nameOf } from "./sports";

type Messages = Anthropic.Beta.BetaMessageParam[];
const MODEL = "claude-opus-5-6", PLACE = "pulswerk.coach", DAYS = 30;

export const loadCoachKey = () => { try { return localStorage.getItem(PLACE) ?? ""; } catch { return ""; } };
export const saveCoachKey = (key: string) => { try { if (key) localStorage.setItem(PLACE, key); else localStorage.removeItem(PLACE); } catch { /* gilt nur jetzt */ } };
export const validCoachKey = (key: string) => /^sk-ant-(?!admin)[\w-]{20,}$/.test(key);

const v = (x: number | null | undefined, digits = 0) => (x == null ? "-" : num(x, digits));
const minuteClock = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;

/** Alles, was der Coach über dich erfährt. Ohne Orte, Strecken, Geräteschlüssel und Kennungen. */
export function describe(days: Map<DayKey, Day>, data: Data, p: Profile, today: DayKey, now = Date.now() / 1000): string {
  const list = [...days.values()].filter((d) => d.key > shiftDay(today, -DAYS) && d.key <= today), current = days.get(today), score = current?.recovery?.score ?? null;
  const night = tonight([...days.values()].flatMap((d) => d.sleep ?? []), p.sleepGoal, current?.strain ?? 0, p.wake), age = bodyAge(days, today, p);
  const known = effects(days, data.journal, today).filter((e) => e.diff), week = list.filter((d) => d.key > shiftDay(today, -7)).flatMap((d) => d.workouts.flatMap((w) => w.stats.muscle ?? []));
  return [
    `Stand: ${today}, ${clock(now)} Uhr. Der heutige Tag läuft noch, seine Belastung und Schritte sind unvollständig.`,
    `Profil: Alter ${v(p.age)}, Geschlecht ${p.sex ?? "-"}, Gewicht ${v(p.weight)} kg, Höchstpuls ${maxHr(p)}, Untergrenzen der Pulszonen 1 bis 5: ${zoneBounds(p).join(", ")}, Schlafziel ${hours(p.sleepGoal)} h.`,
    score === null ? "Für heute gibt es keinen Erholungswert und darum kein Belastungsziel." : `Belastungsziel heute: ${strainTarget(score).join(" bis ")}, bisher ${v(current?.strain, 1)}.`,
    night ? `Schlafplan heute Nacht: ins Bett um ${minuteClock(night.bed)}, aufstehen um ${minuteClock(night.wake)}. Bedarf ${hours(night.need.total)} h = Ziel ${hours(night.need.goal)} + Schlafmangel ${night.need.debt} min + Belastung ${night.need.strain} min.` : "Für einen Schlafplan fehlen Nächte.",
    age.age === null ? "Körperalter: noch zu wenig Daten." : `Körperalter ${v(age.age, 1)} Jahre, Alterungsfaktor ${v(age.pace, 1)}. Einfluss in Jahren (minus ist günstig): ${age.factors.filter((f) => f.years !== null).map((f) => `${{ sleep: "Schlafdauer", rhythm: "Schlafrhythmus", steps: "Schritte", easy: "Zone 1-3", hard: "Zone 4-5", strength: "Krafttraining", rhr: "Ruhepuls", vo2max: "VO2max geschätzt" }[f.id]} ${v(f.years, 1)}`).join(", ")}.`,
    known.length ? `Tagebuch, Unterschied der Erholung am Morgen danach (mit minus ohne): ${known.map((e) => `${habitName(e.id)} ${v(e.diff!.recovery, 1)} Punkte bei ${e.yes} zu ${e.no} Tagen${e.clear ? "" : " (nicht eindeutig)"}`).join("; ")}.` : "Tagebuch: noch zu wenige Einträge für einen Vergleich.",
    week.length ? `Kraftsätze der letzten 7 Tage je Muskelgruppe: ${GROUPS.map((g) => `${g} ${v(week.reduce((n, m) => n + m.groups[g], 0), 1)}`).join(", ")}.` : "Keine eingetragenen Kraftsätze in den letzten 7 Tagen.",
    "",
    `Die letzten ${DAYS} Tage. Erholung in %, HRV in ms, Ruhepuls und Puls in bpm, Schlaf in h:min, Belastung von 0 bis 21, "-" heißt nicht gemessen.`,
    "Tag | Erholung | HRV | Ruhepuls | Schlaf von-bis | geschlafen/Bedarf | Tief | REM | Schlafwert | Belastung | Schritte | Aktivitäten | Tagebuch",
    ...list.map((d) => { const s = d.sleep, tags = data.journal[d.key]; return [d.key, v(d.recovery?.score), v(s?.hrv), v(s?.rhr), s ? `${clock(s.night.start)}-${clock(s.night.end)}` : "-", s ? `${hours(s.asleep)}/${hours(d.need)}` : "-", s ? hours(s.night.minutes.tief) : "-", s && s.night.minutes.rem !== null ? hours(s.night.minutes.rem) : "-", v(d.sleepScore), v(d.strain, 1), v(d.steps),
      d.workouts.map(({ workout: w, stats: x }) => `${nameOf(w)} ${Math.round(x.active / 60)} min${w.distance ? ` ${num(w.distance / 1000, 1)} km` : ""} Belastung ${v(x.strain, 1)} Puls ${v(x.average)}/${v(x.peak)}${x.cooldown?.seconds ? ` erholt nach ${Math.round(x.cooldown.seconds / 60)} min` : ""}`).join("; ") || "-", tags ? tags.map(habitName).join(", ") || "nichts davon" : "nicht ausgefüllt"].join(" | "); }),
  ].join("\n");
}

const system = (facts: string) => `Du bist der Coach in Pulswerk, einer privaten App, die einen Amazfit Helio Strap ausliest. Du sprichst mit der Person, die ihn trägt, auf Deutsch und per du.

Antworte mit den Messwerten unten und nenne die Zahlen, auf die du dich stützt. Steht etwas nicht darin, sag das, statt es zu schätzen. Beginne mit der Antwort und bleib bei zwei bis sechs Sätzen, außer es wird mehr verlangt. Schreib reinen Text ohne Markdown, Aufzählungen nur mit "- " am Zeilenanfang.

Erholung, Belastung, Schlafbedarf und Körperalter sind Schätzungen dieser App, Phasen und HRV Messungen am Arm mit Ungenauigkeit. Unterschiede im Tagebuch sind Zusammenhänge, keine bewiesenen Ursachen. Du stellst keine Diagnosen. Bei Beschwerden wie Brustschmerz, Atemnot, Ohnmacht oder dauerhaft auffälligen Werten rätst du zu ärztlicher Hilfe.

<messwerte>
${facts}
</messwerte>`;

export type Turn = { who: "du" | "coach"; text: string; note?: string };
type Chat = { turns: Turn[]; busy: boolean };
let chat: Chat = { turns: [], busy: false }, history: Messages = [], prompt = "", stop: (() => void) | null = null, round = 0;
const listeners = new Set<() => void>();
const set = (next: Chat) => { chat = next; listeners.forEach((f) => f()); };
export const useCoach = () => useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, () => chat);
export const stopCoach = () => stop?.();
export function newChat() { round++; stop?.(); history = []; prompt = ""; set({ turns: [], busy: false }); }

/** Was nach einem Wechsel des Modells mitten in der Antwort nicht zurückgeschickt werden darf: Denkschritte vor dem letzten Wechsel. */
export function replay(content: Anthropic.Beta.BetaContentBlock[]): Anthropic.Beta.BetaContentBlockParam[] {
  const last = content.findLastIndex((b) => b.type === "fallback");
  return content.filter((b, i) => i >= last || (b.type !== "thinking" && b.type !== "redacted_thinking")) as Anthropic.Beta.BetaContentBlockParam[];
}

/** `facts` wird nur zu Beginn eines Gesprächs gelesen, damit alle Antworten auf demselben Stand beruhen. */
export async function ask(question: string, facts: () => string) {
  if (chat.busy) return;
  const id = ++round, before = chat.turns, key = loadCoachKey();
  let text = "";
  const show = (busy: boolean, note?: string) => { if (id === round) set({ turns: [...before, { who: "du", text: question }, { who: "coach", text, note }], busy }); };
  show(true);
  const { default: Client } = await import("@anthropic-ai/sdk");
  if (id !== round) return;
  let stopped = false;
  try {
    if (!prompt) prompt = system(facts());
    const messages: Messages = [...history, { role: "user", content: question }];
    // Der Schlüssel gehört der Person am Gerät und geht nur an Anthropic. Darum ist der Aufruf aus dem Browser hier vertretbar.
    const stream = new Client({ apiKey: key, dangerouslyAllowBrowser: true }).beta.messages.stream({
      model: MODEL, max_tokens: 16000, output_config: { effort: "medium" }, cache_control: { type: "ephemeral" }, system: prompt, messages,
      betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
    });
    stop = () => { stopped = true; stream.abort(); };
    stream.on("text", (t) => { text += t; show(true); });
    const answer = await stream.finalMessage();
    if (id !== round) return;
    if (answer.stop_reason === "refusal") return show(false, "Diese Frage beantwortet der Coach nicht. Formuliere sie anders.");
    history = [...messages, { role: "assistant", content: replay(answer.content) }];
    show(false, answer.stop_reason === "max_tokens" ? "Die Antwort war zu lang und bricht hier ab." : undefined);
  } catch (e) {
    show(false, stopped ? "Abgebrochen." : e instanceof Client.AuthenticationError ? "Der Schlüssel wird nicht angenommen. Lösche ihn unten und trag ihn neu ein." : e instanceof Client.PermissionDeniedError ? "Dieser Schlüssel darf das Modell nicht nutzen." : e instanceof Client.RateLimitError ? "Gerade sind es zu viele Anfragen. Versuche es in einer Minute wieder." : e instanceof Client.APIConnectionError ? "Keine Verbindung zu Anthropic. Bist du online?" : e instanceof Client.APIError ? (/credit balance/i.test(e.message) ? "Dein Guthaben bei Anthropic ist leer." : `Anthropic meldet einen Fehler${e.status ? ` (${e.status})` : ""}. Versuche es noch einmal.`) : "Das hat nicht geklappt. Versuche es noch einmal.");
  } finally { if (id === round) stop = null; }
}
