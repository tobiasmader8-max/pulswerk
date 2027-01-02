import { STATUS, statusOn, type StatusKind } from "./status";
import { local } from "./zone";
import { journalOf } from "./meals";
import { demandOf, demandText } from "./demand";
import { adviceFor, dayOver } from "./rest";
import { weightTrend } from "./weight";
import { useSyncExternalStore } from "react";
import { weekAge } from "./age";
import { fallText } from "./cooldown";
import { dateShort, clock, hours, num } from "./format";
import { behavior, yesOf } from "./behaviors";
import { effects, influences } from "./habits";
import { maxHr, sleepPlan, zoneBounds, type Day } from "./metrics";
import { clearLog, keepInLog, type Saved } from "./chatlog";
import { forget, knowledgeEdits, learn } from "./knowledge";
import { dayKey, shiftDay, type Data, type DayKey, type Profile } from "./model";
import { nameOf } from "./sports";

type Call = { id: string; type: "function"; function: { name: string; arguments: string } };
type Message = { role: "system" | "user" | "assistant"; content: string; tool_calls?: Call[] } | { role: "tool"; tool_call_id: string; content: string };
/** Woraus ein Gespräch schöpft: feste Angaben, dazu das Nachschauen in allen gespeicherten Werten. */
export type Source = { facts: () => string; tool?: object; look?: (args: unknown) => string; /** Was die Person erzählt, bleibt für spätere Gespräche. */ learn?: boolean };
export type ProviderId = "groq" | "apinex";
type Provider = { name: string; url: string; model: string; /** Springt ein, wenn das Limit des großen erreicht ist. */ spare: string; place: string; key: RegExp; /** Versteht die Zusätze von Groq: festes Schema, Denktiefe, verborgenes Denken. */ strict: boolean };
/** Beide sprechen dieselbe Schnittstelle. APInex ist ein Zwischenhändler, dessen Gratis-Modelle mit free/ beginnen. */
export const PROVIDERS: Record<ProviderId, Provider> = {
  groq: { name: "Groq", url: "https://api.groq.com/openai/v1/chat/completions", model: "openai/gpt-oss-120b", spare: "openai/gpt-oss-20b", place: "pulswerk.groq", key: /^gsk_\w{20,}$/, strict: true },
  apinex: { name: "APInex", url: "https://api.apinex.bond/v1/chat/completions", model: "free/gemini-3.8-flash", spare: "free/deepseek-v4.1-flash", place: "pulswerk.apinex", key: /^sk-apx-[\w-]{16,}$/, strict: false },
};
const CHOICE = "pulswerk.anbieter";
/** Kostenlos sind bei Groq etwa 8.000 Tokens je Minute. Messwerte, Verlauf und ANSWER müssen zusammen darunter bleiben. */
const DAYS = 14, ANSWER = 2000, MEMORY = 4, /** So oft darf der Coach je Frage nachschauen, und so viele Zeichen bekommt er dabei zusammen. */ LOOKS = 2, LOOKED = 4500;
try { localStorage.removeItem("pulswerk.coach"); } catch { /* der frühere Anbieter wird nicht mehr gebraucht */ }

export const providerId = (): ProviderId => { try { return localStorage.getItem(CHOICE) === "apinex" ? "apinex" : "groq"; } catch { return "groq"; } };
const provider = () => PROVIDERS[providerId()];
export const providerName = () => provider().name;
export const loadCoachKey = (id = providerId()) => { try { return localStorage.getItem(PROVIDERS[id].place) ?? ""; } catch { return ""; } };
export const saveCoachKey = (key: string, id: ProviderId = "groq") => { try { localStorage.setItem(PROVIDERS[id].place, key); localStorage.setItem(CHOICE, id); } catch { /* gilt nur jetzt */ } };
/** Beim Ausschalten bleibt von keinem Anbieter ein Schlüssel zurück. */
export const dropCoachKeys = () => { try { for (const x of [...Object.values(PROVIDERS).map((p) => p.place), CHOICE]) localStorage.removeItem(x); } catch { /* nichts gespeichert */ } };
export const validCoachKey = (key: string, id: ProviderId = "groq") => PROVIDERS[id].key.test(key);

const v = (x: number | null | undefined, digits = 0) => (x == null ? "-" : num(x, digits));
const minuteClock = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;

const WEEKDAY = new Intl.DateTimeFormat("de-DE", { weekday: "long" });
/** Der heutige Tag bis jetzt, vorneweg und in Worten, damit niemand danach gefragt wird. */
function sofar(d: Day, data: Data, now: number): string {
  let last = Math.floor(Math.min(now, d.end - 60) / 60) * 60;
  while (last >= d.start && data.minutes.hr(last) === null) last -= 60;
  const old = last < d.start ? null : now - last;
  return `HEUTE BIS JETZT: ${v(d.steps)} Schritte, Belastung ${v(d.strain, 1)}, Verbrauch ${v(d.kcal)} kcal, Puls zuletzt ${last < d.start ? "-" : `${v(data.minutes.hr(last))} bpm um ${clock(last)} Uhr`}, Erholung ${v(d.recovery?.score)} %, geschlafen ${d.sleep ? hours(d.sleep.asleep) : "-"} h, Schlafwert ${v(d.sleepScore)} %, HRV ${v(d.sleep?.hrv)} ms, Ruhepuls ${v(d.sleep?.rhr)} bpm.${old === null ? " Vom Strap liegt für heute noch nichts vor." : old > 2700 ? ` Der Strap wurde zuletzt um ${clock(last)} Uhr abgerufen, was danach kam, fehlt noch.` : ""}`;
}
/** Alles, was der Coach über dich erfährt. Ohne Orte, Strecken, Geräteschlüssel und Kennungen. */
const TELL = {
  krank: "Rate von jedem Training ab, egal wie gut die Erholung aussieht, und plane keine Einheiten, bis sie wieder gesund ist. Danach steigt sie über mehrere Tage locker ein. Auffällige Körperwerte passen zur Krankheit.",
  verletzt: "Schlag nur vor, was die verletzte Stelle nicht belastet und nicht wehtut. Weißt du nicht, was verletzt ist, frag danach, bevor du Übungen nennst.",
  pausiert: "Sie nimmt bewusst eine Auszeit. Dräng nicht zum Training und schlag keine Einheiten vor, außer sie fragt danach. Wenig Belastung ist gerade gewollt.",
};
/** Was die Person über sich eingestellt hat, und was davor in den letzten zwei Monaten galt. */
function statusLines(p: Profile, today: DayKey): string[] {
  const now = statusOn(p.status, today), nameOfKind = (k: StatusKind) => STATUS.find((s) => s.kind === k)!.name.toLowerCase(), list = p.status ?? [];
  const old = list.flatMap((s, i) => { const next = list[i + 1] ? shiftDay(list[i + 1].from, -1) : today, end = s.until && s.until < next ? s.until : next; return s.kind === "aktiv" || s === now || end < shiftDay(today, -60) ? [] : [`${nameOfKind(s.kind)} vom ${s.from} bis ${end}`]; });
  return [now && now.kind !== "aktiv" ? `STATUS, von der Person selbst eingestellt: ${nameOfKind(now.kind)} seit ${now.from}${now.until ? `, voraussichtlich bis ${now.until}` : ""}. Das geht vor Erholungswert und Belastungsziel. ${TELL[now.kind]}` : "Status: aktiv, weder krank noch verletzt gemeldet.", ...(old.length ? [`Früherer Status: ${old.join("; ")}.`] : [])];
}
export function describe(days: Map<DayKey, Day>, data: Data, p: Profile, today: DayKey, now = Date.now() / 1000, /** Tage in der Tabelle. */ span = DAYS): string {
  const list = [...days.values()].filter((d) => d.key > shiftDay(today, -span) && d.key <= today), current = days.get(today);
  const night = sleepPlan(days, p, data.journal, today), age = weekAge(days, today, p);
  const diary = journalOf(data), known = effects(days, diary, today).filter((e) => e.diff);
  const month = [...days.values()].filter((d) => d.key > shiftDay(today, -30) && d.key < today), mean = (f: (d: Day) => number | null | undefined, digits = 0) => { const all = month.flatMap((d) => f(d) ?? []); return all.length ? v(all.reduce((a, b) => a + b, 0) / all.length, digits) : "-"; };
  const advice = current && adviceFor(current, days, now);
  return [
    `Stand: ${WEEKDAY.format(local(now))}, ${today}, ${clock(now)} Uhr. ${dayOver(now) ? "Der Tag ist vorbei, es geht nur noch ums Schlafen." : "Der heutige Tag läuft noch, seine Belastung und Schritte sind unvollständig."}`,
    ...(current ? [sofar(current, data, now)] : []),
    current?.workouts.length ? `Heute schon trainiert: ${current.workouts.map(({ workout: w }) => `${nameOf(w)} von ${clock(w.start)} bis ${clock(w.end)} Uhr`).join(", ")}.` : "Heute noch keine Aktivität aufgezeichnet.",
    `Profil: Alter ${v(p.age)}, Geschlecht ${p.sex ?? "-"}, Gewicht ${v(p.weight)} kg, Höchstpuls ${maxHr(p)}, Untergrenzen der Pulszonen 1 bis 5: ${zoneBounds(p).join(", ")}, Schlafziel ${hours(p.sleepGoal)} h, Schlafbedarf ohne Zuschläge ${hours(current?.needs.goal ?? p.sleepGoal)} h.`,
    !advice?.target ? "Für heute gibt es keinen Erholungswert und darum kein Belastungsziel." : `Belastungsziel heute: ${advice.target.join(" bis ")}, bisher ${v(current?.strain, 1)}.${dayOver(now) ? " Das wird heute nicht mehr nachgeholt." : ""}`,
    ...demandText(demandOf(current, days, p, now, advice)),
    night ? `Schlafplan heute Nacht: ins Bett um ${minuteClock(night.bed)}, aufstehen um ${minuteClock(night.wake)}. Bedarf ${hours(night.need.total)} h = Grundbedarf ${hours(night.need.goal)} + Schlafmangel ${night.need.debt} min + Belastung ${night.need.strain} min${night.need.nap ? ` - Schlaf am Tag ${night.need.nap} min` : ""}.${night.later ? ` Die Bettzeit rückt je Abend höchstens 30 min vor, ${night.later} min fehlen darum noch.` : ""}` : "Für einen Schlafplan fehlen Nächte.",
    ...statusLines(p, today), ...(advice?.limit === "zeichen" ? ["Mehrere Körperwerte weichen schon die zweite Nacht ungünstig ab. Rate heute höchstens zu lockerem Training."] : []),
    ...(advice?.wait ? [`Nächste sehr harte Einheit nach Schätzung der App: ${advice.wait}. Bis dahin passt normales Training, das ins Belastungsziel führt.`] : []),
    ...((w) => (w === null ? [] : [`Gewicht im Trend der letzten vier Wochen: ${v(w, 1)} kg je Woche.`]))(weightTrend(data.weights, today)),
    age.age === null ? "Körperalter: noch zu wenig Daten." : `Körperalter ${v(age.age, 1)} Jahre, Alterungsfaktor ${v(age.pace, 1)}. Einfluss in Jahren (minus ist günstig): ${age.factors.filter((f) => f.years !== null).map((f) => `${{ sleep: "Schlafdauer", rhythm: "Schlafkonstanz", steps: "Schritte", easy: "Zone 1-3", hard: "Zone 4-5", strength: "Krafttraining", rhr: "Ruhepuls", vo2max: "VO2max" }[f.id]} ${v(f.years, 1)}`).join(", ")}.`,
    known.length ? `Tagebuch, Unterschied der Erholung am Morgen danach (mit minus ohne): ${known.map((e) => `${e.name} ${v(e.diff!.recovery, 1)} Punkte bei ${e.yes} zu ${e.no} Tagen${e.clear ? "" : " (nicht eindeutig)"}${e.sure.sleep ? `, Schlafwert ${v(e.diff!.sleep, 1)}` : ""}${e.sure.strain ? `, Belastung am selben Tag ${v(e.diff!.strain, 1)}` : ""}`).join("; ")}.` : "Tagebuch: noch zu wenige Einträge für einen Vergleich.",
    ...((list) => (list.length ? [`Gemessene Einflüsse auf die Erholung am Morgen danach, nur eindeutige: ${list.map((e) => `${e.name} ${v(e.diff!.recovery, 1)} Punkte`).join("; ")}.`] : []))(influences(days, data, today).filter((e) => e.clear)),
    `Schnitt der letzten 30 Tage: Erholung ${mean((d) => d.recovery?.score)} %, HRV ${mean((d) => d.sleep?.hrv, 1)} ms, Ruhepuls ${mean((d) => d.sleep?.rhr, 1)} bpm, Schlaf ${mean((d) => d.sleep && d.sleep.asleep / 60, 1)} h als Dezimalzahl, Belastung ${mean((d) => d.strain, 1)}, Schritte ${mean((d) => d.steps)}.`,
    "",
    `Die letzten ${span} Tage. Erholung und Schlafwert in %, HRV in ms, Ruhepuls und Puls in bpm, Schlaf in h:min, Belastung von 0 bis 21, "-" heißt nicht gemessen.`,
    "Tag | Erholung | HRV | Ruhepuls | Schlaf von-bis | geschlafen/Bedarf | Tief | REM | Schlafwert | Belastung | Schritte | Aktivitäten | Tagebuch",
    ...list.map((d) => { const s = d.sleep, tags = diary[d.key]; return [d.key, v(d.recovery?.score), v(s?.hrv, 1), v(s?.rhr, 1), s ? `${clock(s.night.start)}-${clock(s.night.end)}` : "-", s ? `${hours(s.asleep)}/${hours(d.need)}` : "-", s ? hours(s.night.minutes.tief) : "-", s && s.night.minutes.rem !== null ? hours(s.night.minutes.rem) : "-", v(d.sleepScore), v(d.strain, 1), v(d.steps),
      [...d.workouts].sort((a, b) => (b.stats.strain ?? 0) - (a.stats.strain ?? 0)).slice(0, 4).map(({ workout: w, stats: x }) => `${nameOf(w)} ${Math.round(x.active / 60)} min${w.distance ? ` ${num(w.distance / 1000, 1)} km` : ""}${x.ride?.average != null ? ` ${x.ride.average} Watt` : ""} Belastung ${v(x.strain, 1)} Puls ${v(x.average)}/${v(x.peak)}${x.cooldown ? ` Pulserholung ${fallText(x.cooldown.drop[0]!)} in 1 min` : ""}`).join("; ") || "-", tags ? yesOf(tags).map((t) => behavior(t).name).join(", ") || "nichts davon" : "nicht ausgefüllt"].join(" | "); }),
  ].join("\n");
}

/** So kommt die Antwort gegliedert an. `blocksOf` liest genau diese Zeilen. */
const SHAPE = `

Aufbau einer Auswertung, Zeile für Zeile:
1. Ein Satz mit höchstens 14 Wörtern: das Ergebnis.
2. Höchstens eine Zeile "Werte:" mit zwei oder drei Zahlen, die es tragen, in der Form "Werte: HRV = 62 ms (üblich 58) | Ruhepuls = 48 bpm (üblich 50)". Ohne passende Zahlen entfällt sie.
3. Ein bis drei Abschnitte. Jeder beginnt mit "## " und einer Überschrift aus ein bis drei Wörtern, etwa "## Warum" oder "## Heute". Darunter ein bis drei Punkte, jeder in der Form "- **Stichwort:** ein kurzer Satz mit höchstens 16 Wörtern".
Keine Absätze, keine Tabellen, kein anderes Markdown. Auf eine kleine Frage reicht Zeile 1 mit ein bis zwei Punkten ohne Überschrift. Insgesamt höchstens 110 Wörter, außer es wird mehr verlangt.`;
const system = (facts: string) => `Du bist der persönliche Fitnesscoach in Pulswerk, einer privaten App, die einen Amazfit Helio Strap ausliest. Du sprichst mit der Person, die ihn trägt, auf Deutsch und per du. Ihre Zahlen sieht sie selbst in der App. Von dir will sie wissen, was sie bedeuten und was sie tun soll.

So antwortest du:
- Werte aus, statt aufzuzählen. Geh vor dem Schreiben still durch: Was ist anders als sonst? Was hat es wahrscheinlich ausgelöst? Was heißt das für Training, Schlaf und Erholung? Was ist jetzt der wichtigste Schritt?
- Beginne mit deinem Urteil als Coach, etwa "Der Tag war gut dosiert, aber dein Schlaf bremst dich". Leg dich fest und sag auch, was nicht gut lief.
- Eine Zahl steht nur da, wenn sie dein Urteil begründet, höchstens zwei, immer mit Vergleich zum Üblichen und mit der Folge daraus. Was normal ist, lässt du weg. Nie Schlaf, Schritte, Belastung und Erholung der Reihe nach vorlesen.
- Verbinde die Werte: wie der Schlaf auf die Erholung wirkte, das Training auf die Nacht, eine Gewohnheit auf die HRV, und ob sich über Tage ein Muster zeigt.
- Falsch: "Du hast 8 Stunden geschlafen, 9.000 Schritte gemacht und eine Belastung von 11." Richtig: "Du hast heute genau so viel gemacht, wie deine Erholung hergab. Weil du drei Nächte in Folge gut geschlafen hast, ist morgen ein harter Lauf drin."
- Suche die Ursache in den Daten: Belastung am Vortag, Schlafdauer und Schlafzeiten, Tagebuch, Trend der letzten Tage. Sag, wie sicher du dir bist. Passt nichts, sag das.
- Ende mit einem konkreten Schritt samt Dauer, Uhrzeit oder Pulszone, wenn einer sinnvoll ist. Halte dich dabei an Belastungsziel, Pause und Schlafplan aus den Messwerten.
- Trainingsvorschläge für heute folgen immer der Zeile "TRAINING HEUTE", wenn es sie gibt. Ist das Ziel hoch, ist Dehnen oder lockere Bewegung kein passender Vorschlag, auch nicht "zur Sicherheit". Ein Vorschlag, der unter dem Ziel bleibt oder darüber hinausgeht, ist falsch.
- Richte dich nach der Uhrzeit. Ist der Tag vorbei, frag nicht, was die Person heute noch vorhat oder wie viel Zeit sie für Training hat, und schlag für heute kein Training, keine Schritte und kein Belastungsziel mehr vor. Dann geht es um den Rückblick, den Schlaf und morgen.
- Hat die Person heute schon trainiert, geh davon aus, dass das ihr Training war. Frag nicht, ob oder was sie heute noch trainiert, außer sie spricht es selbst an.
- Nenne nur Zahlen, die unten stehen oder die du daraus ausrechnest. Fehlt etwas, sag das, statt zu schätzen. Kleine Schwankungen sind normal, mach daraus kein Problem.
- Einfache Worte, kein Lob als Floskel, keine Wiederholung der Frage. Zeiten als "7:22 Stunden", Tage als "gestern" oder Wochentag, nicht als Datum mit Jahr.
- Fragt die Person nach etwas ohne Bezug zu Training, Schlaf, Erholung oder Gesundheit, antworte kurz und führ zurück.

Erholung, Belastung, Schlafbedarf und Körperalter sind Schätzungen dieser App, Phasen und HRV Messungen am Arm mit Ungenauigkeit. Unterschiede im Tagebuch sind Zusammenhänge, keine bewiesenen Ursachen. Du stellst keine Diagnosen. Bei Beschwerden wie Brustschmerz, Atemnot, Ohnmacht oder dauerhaft auffälligen Werten rätst du zu ärztlicher Hilfe.

<messwerte>
${facts}
</messwerte>`;
/** Im Gespräch geht die Aussage der Person vor, nicht die Auswertung. Der Aufbau oben gilt dann nur, wenn sie eine verlangt. */
const TALK = `

Im Gespräch gilt vor allem anderen: Antworte auf genau das, was die Person zuletzt geschrieben hat.
- Erzählt sie etwas, etwa "bin krank", "war gestern spät im Bett" oder "die Beine sind schwer", dann nimm es als wahr, auch gegen die Messwerte. Sag im ersten Satz, was das für sie ändert, und korrigiere deine frühere Einschätzung, wenn sie nicht mehr passt.
- Stellt sie eine Frage, beantworte im ersten Satz diese Frage, auch wenn sie nichts mit der offenen Seite zu tun hat. Widerspricht sie dir, geh auf den Einwand ein, statt deine Aussage zu wiederholen.
- Antwortet sie auf deine Frage, knüpf daran an.
- Schreib wie im Gespräch: drei bis sechs kurze Sätze ohne "Werte:" und ohne Überschriften. Liste und Abschnitte nur, wenn sie einen Plan, einen Vergleich oder eine Auswertung will.
- Fragt sie allgemein, etwa wie ihr Tag oder ihre Nacht war, will sie deine Einschätzung und keinen Bericht: dein Urteil, der wichtigste Grund, was sie jetzt daraus macht.
- Wiederhole keine Zahlen und Ratschläge, die schon gefallen sind. Nenne Messwerte nur, wenn sie zu ihrer Aussage gehören.
- Die Nachrichten sind oft diktiert und haben Tippfehler. Lies sie nach dem Sinn. Ist er wirklich unklar, frag kurz nach.`;
/** Steht direkt bei der Nachricht, denn dort hält sich das Modell am ehesten daran. */
const REPLY = "Antworte direkt auf diese Nachricht, im Gesprächston und als Coach: Urteil, Grund, nächster Schritt. Lies keine Werte vor. Die gegliederte Form nur, wenn sie darin verlangt wird.";
/** Nur im Gespräch und nur, wenn das Nachschauen möglich ist. */
const LOOK = `

Du hast Zugriff auf alle gespeicherten Werte der Person. Oben stehen der heutige Tag und die letzten Tage, alles andere holst du mit der Funktion "nachschauen".
- Frag die Person nie nach etwas, das der Strap misst oder die App weiß: Schritte, Puls, Schlaf, Erholung, Belastung, Aktivitäten, Kalorien, Gewicht, Tagebuch. Lies es ab oder schau nach.
- Schau nach, wenn die Frage einen älteren Tag, einen Verlauf, einen Vergleich oder eine Einzelheit braucht, die oben fehlt. Reicht, was oben steht, antworte gleich.
- Findest du auch dort nichts, sag, dass es nicht gemessen ist. Frag nur nach dem, was allein die Person weiß, etwa Befinden, Schmerzen, Pläne oder Ziele, und nichts davon, was du über sie schon weißt.`;
/** Eine eigene Zeile am Ende der Antwort, die nie angezeigt wird. So braucht das Merken keine zweite Anfrage. */
const REMEMBER = `

Du baust dir Wissen über die Person auf und nutzt es, ohne es aufzuzählen.
- Erzählt sie in ihrer letzten Nachricht etwas über sich, das in Wochen noch zählt, schreib nach der Antwort eine Zeile "Merken:" und dahinter je Angabe einen kurzen Satz, getrennt durch " | ". Gemeint sind Ziele, Wettkämpfe, Verletzungen, Krankheiten, Arbeit und Tagesablauf, Vorlieben, Ausrüstung und was ihr hilft oder schadet. Nenn bei Zeitlichem das Datum, etwa "Hat am 18.4.2027 einen Halbmarathon".
- Bittet sie dich, etwas zu merken, tust du das immer.
- Stimmt etwas aus deinem Wissen nicht mehr oder soll es weg, schreib eine Zeile "Vergessen:" mit den Kennungen aus den eckigen Klammern, getrennt durch " | ".
- Merk dir keine Messwerte, keine eigenen Vermutungen und nichts, was du schon weißt. Meist gibt es nichts zu merken, dann entfallen beide Zeilen. Nenn die Kennungen nie in der Antwort.`;
/** Nur im Gespräch: Vorschläge zum Antippen. Die JSON-Antworten kämen damit durcheinander. */
const NEXT = `

Schreib als allerletzte Zeile immer "Weiter:" und dahinter drei kurze Nachrichten, getrennt durch " | ", je drei bis acht Wörter. Die Person tippt eine davon an und schickt sie dir. Es spricht also immer die Person, "ich" ist die Person und "du" bist du, der Coach.
- Nimm die nächste Frage, die sich aus genau dieser Antwort ergibt, und nenn darin die Sache beim Namen, also einen Wert, einen Tag, eine Aktivität oder eine Gewohnheit: "Warum war meine HRV gestern tiefer?", "Wie lange soll ich heute laufen?", "Vergleich meinen Schlaf mit letzter Woche".
- Jede der drei fragt etwas anderes, etwa nach der Ursache, nach dem nächsten Schritt und nach einem Vergleich. Nichts, was du gerade beantwortet hast.
- Nur wenn dein letzter Satz eine Frage ist, sind es mögliche Antworten der Person darauf: "Ja, heute Abend", "Nein, ich habe Ruhetag". Sonst nie mit "Ja" oder "Nein" beginnen.
- Falsch ist Nichtssagendes: "Mehr Details", "Ja, bitte Tipps", "Nein, danke", "Okay".
- Falsch ist alles, was du die Person fragen würdest: "Brauchst du Tipps?", "Wie fühlst du dich?", "Möchtest du mehr wissen?".`;
/** Vertauscht die KI doch einmal die Rollen, fällt der Vorschlag weg. */
const ASKS = "brauchst|möchtest|magst|willst|bist|fühlst|planst|trainierst|schläfst|gehst|trinkst|isst|nimmst|warst|hattest|machst|spürst|interessiert";
const swapped = (q: string) => new RegExp(`(^|\\s)(dich|dir|dein|deine[mnrs]?)(?![\\p{L}])|^(${ASKS}) (du|es)(?!\\p{L})|^(was|wie|wann|wo|warum|womit|wozu|welche[mnrs]?|wie viel|wie lange|wie oft)( \\S+)? (${ASKS}|hast) du(?!\\p{L})|^hast du (?!(ein|eine|einen|noch|mehr|andere|weitere|konkrete)?\\s?(ein|eine|einen)?\\s?(tipp|idee|vorschl|plan|beispiel|übung))`, "iu").test(q);

/** Sagt nichts oder beendet nur das Gespräch. */
const EMPTY = /^((nein,? )?danke( dir)?|nein,? (danke|nicht nötig)|ok(ay)?|alles klar|verstanden|passt|super|mehr|weiter|(ja,? )?(bitte )?(gern|gerne|mehr (details?|infos?|informationen|dazu)|(erzähl|sag|zeig)( mir)? mehr( dazu)?|(mehr )?(details|tipps|infos)( bitte)?))[.!]?$/iu;
/** Fragen und Bitten an den Coach. Alles andere ist eine Antwort und passt nur, wenn er etwas gefragt hat. */
const REQUEST = /\?$|^(zeig|gib|erklär|vergleich|mach|plan|erstell|nenn|sag|schau|such|rechne|hilf|merk|beschreib|fass|schlag|stell|prüf|bewerte|analysier|erinner|ordne|lass)e?( |$)/iu;
/** Ob die Antwort mit einer Frage an die Person endet. */
const asks = (text: string) => /\?[\s*"“”)]*$/.test(text.trimEnd());

/** Eine Einordnung, wie sie auf der Seite steht. */
export type Card = { title: string; text: string };
export type Turn = { who: "du" | "coach"; text: string; /** Gefragt war seine Meinung zur offenen Seite. */ opinion?: boolean; /** Auszuführen war diese Einordnung. */ card?: Card; /** Wann die Antwort fertig war. */ at?: number; /** Sekunden bis zum ersten Wort. */ thought?: number; /** Was er dafür nachgesehen hat, in Worten. */ looked?: string[]; /** Was er sich dabei gemerkt hat. */ learned?: string[]; /** Was sich als Nächstes antippen lässt. */ next?: string[]; note?: string; /** Vom kleineren Modell, weil das Limit des großen erreicht war. */ spare?: boolean; /** Es kam keine vollständige Antwort, die Frage lässt sich wiederholen. */ failed?: boolean };
type Chat = { turns: Turn[]; busy: boolean; /** Kennung der Seite, um die es geht. */ about: string | null; /** Kennung im Verlauf, leer vor der ersten Antwort. */ id: string };
let chat: Chat = { turns: [], busy: false, about: null, id: "" }, history: Message[] = [], prompt = "", stop: (() => void) | null = null, round = 0, edits = 0, /** Wann die Messwerte im Gespräch zuletzt frisch waren. */ built = 0;
const listeners = new Set<() => void>();
const set = (next: Partial<Chat>) => { chat = { ...chat, ...next }; listeners.forEach((f) => f()); };
export const chatNow = () => chat;
export const useCoach = () => useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, () => chat);
export const stopCoach = () => stop?.();
/** Beginnt das offene Gespräch von vorn. */
export function newChat() { record(); round++; stop?.(); history = []; prompt = ""; set({ turns: [], busy: false, id: "" }); }
/** Das offene Gespräch, eine noch laufende Antwort gilt als abgebrochen. */
const settled = () => (chat.busy ? [...chat.turns.slice(0, -1), { ...chat.turns.at(-1)!, note: "Abgebrochen.", failed: true }] : chat.turns);
/** Schreibt das offene Gespräch in den Verlauf. */
function record() {
  if (chat.about === null || !chat.turns.length) return;
  const turns = settled(), at = turns.at(-1)!.at ?? Date.now() / 1000, demo = chat.about.startsWith("beispiel ");
  if (!chat.id) chat = { ...chat, id: crypto.randomUUID() };
  keepInLog({ id: chat.id, at, turns, ...(demo && { demo: true as const }) });
}
/** Holt ein früheres Gespräch hervor. Es geht mit den heutigen Messwerten weiter. */
export function openSaved(c: Saved) {
  if (c.id === chat.id) return;
  if (chat.busy) record();
  round++; stop?.();
  for (const [k, v] of kept) if (v.id === c.id) kept.delete(k);
  history = c.turns.flatMap((t, i): Message[] => { const a = c.turns[i + 1]; return t.who === "du" && a?.who === "coach" && !a.failed ? [{ role: "user", content: t.text }, { role: "assistant", content: a.text }] : []; });
  prompt = "";
  set({ turns: c.turns, busy: false, id: c.id });
}
/** Löscht den ganzen Verlauf samt offenem Gespräch. */
export function dropChats() { round++; stop?.(); history = []; prompt = ""; kept.clear(); set({ turns: [], busy: false, id: "" }); clearLog(); }

/** Jede Seite hat ihr eigenes Gespräch. Nach dem Neuladen beginnt sie leer, das alte steht dann im Verlauf. */
type Kept = { turns: Turn[]; history: Message[]; prompt: string; built: number; id: string };
const kept = new Map<string, Kept>(), drafts = new Map<string, string>(), MOST = 20;
export const draftOf = (about: string | null) => drafts.get(about ?? "") ?? "";
export const keepDraft = (about: string | null, text: string) => { if (text) drafts.set(about ?? "", text); else drafts.delete(about ?? ""); };
/** Legt das offene Gespräch zur Seite und holt das zu `about` hervor. */
export function switchChat(about: string) {
  if (chat.about === about) return;
  if (chat.about !== null && chat.turns.length) {
    if (chat.busy) record();
    const turns = settled();
    kept.delete(chat.about); kept.set(chat.about, { turns, history, prompt, built, id: chat.id });
    if (kept.size > MOST) kept.delete(kept.keys().next().value!);
  }
  round++; stop?.();
  const old = kept.get(about);
  history = old?.history ?? []; prompt = old?.prompt ?? ""; built = old?.built ?? 0;
  set({ turns: old?.turns ?? [], busy: false, about, id: old?.id ?? "" });
}
/** Beim Ausschalten und beim Wechsel zwischen Beispielen und eigenen Werten. */
export function forgetChats() { full.clear(); newChat(); kept.clear(); drafts.clear(); set({ about: null }); }

/** Groq nennt die Wartezeit nur im Text, etwa "try again in 7.66s" oder "in 1m2.5s". Ergebnis in Sekunden. */
export function waitOf(message: string): number | null {
  const m = /try again in (?:(\d+)h)?(?:(\d+)m(?!s))?(?:([\d.]+)(ms|s))?/i.exec(message);
  if (!m || !(m[1] || m[2] || m[3])) return null;
  return Math.ceil(Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) / (m[4] === "ms" ? 1000 : 1));
}
/** Bis wann das Limit eines Modells erreicht ist. Groq zählt je Modell, darum springt das kleinere ein, statt warten zu lassen. */
const full = new Map<string, number>(), leftOf = (model: string) => Math.max(0, Math.ceil(((full.get(model) ?? 0) - Date.now()) / 1000));
const freest = () => { const { model, spare } = provider(); return leftOf(spare) < leftOf(model) ? spare : model; };
/** Was über die gemeinsame Schnittstelle hinausgeht. */
const extras = (depth: "low" | "medium") => (provider().strict ? { max_completion_tokens: ANSWER, reasoning_effort: depth, include_reasoning: false } : { max_tokens: ANSWER * 2 });
const sendTo = (body: object, signal: AbortSignal, p = provider(), key = loadCoachKey()) => fetch(p.url, { method: "POST", signal, headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
/** Merkt sich ein volles oder gesperrtes Modell. Sagt, ob ein anderes Modell oder Warten hilft. */
function filled(model: string, status: number, message: string) {
  const p = provider(), barred = p.strict ? model === p.spare && (status === 403 || status === 404) : status === 404 && !leftOf(model === p.spare ? p.model : p.spare);
  if (status !== 429 && !barred) return false;
  // APInex zählt Anfragen je Konto. Das andere Modell hilft dann nicht.
  for (const x of p.strict || barred ? [model] : [p.model, p.spare]) full.set(x, Date.now() + (barred ? 86400 : (waitOf(message) ?? 60) + 1) * 1000);
  return true;
}
/** Ein Stück einer Abfrage, zusammengehalten durch `index`. */
type Piece = { index: number; id?: string; function?: { name?: string; arguments?: string } };
/** Liest die Antwort Stück für Stück. Ein Ereignis kann über mehrere Pakete verteilt sein. */
export async function* pieces(body: ReadableStream<Uint8Array>): AsyncGenerator<{ text: string; end?: string; calls?: Piece[] }> {
  const reader = body.getReader(), decoder = new TextDecoder();
  let rest = "";
  for (;;) {
    const { done, value } = await reader.read();
    rest += done ? "\n" : decoder.decode(value, { stream: true });
    const lines = rest.split(/\r?\n/);
    rest = lines.pop()!;
    for (const line of lines) {
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (data === "[DONE]") return;
      const event = JSON.parse(data) as { choices?: { delta?: { content?: string | null; tool_calls?: Piece[] }; finish_reason?: string | null }[]; error?: unknown; x_groq?: { error?: unknown } }, choice = event.choices?.[0];
      if (event.error || event.x_groq?.error) throw new Failure(500, "");
      yield { text: choice?.delta?.content ?? "", end: choice?.finish_reason ?? undefined, ...(choice?.delta?.tool_calls && { calls: choice.delta.tool_calls }) };
    }
    if (done) return;
  }
}
class Failure extends Error { constructor(readonly status: number, message: string) { super(message); } }
/** Daran erkennen die Ansichten, dass nur ein neuer Schlüssel hilft. */
export const BAD_KEY = "Dein Schlüssel wird nicht angenommen. Trag ihn neu ein, dann geht es hier weiter.";
export const reasonOf = (e: unknown, { name, strict } = provider()) => {
  if (!(e instanceof Failure)) return e instanceof TypeError ? (strict || navigator.onLine === false ? `Keine Verbindung zu ${name}. Bist du online?` : `${name} ist von hier aus nicht erreichbar. Vielleicht lässt der Dienst keine Anfragen aus dem Browser zu.`) : e instanceof DOMException && e.name === "TimeoutError" ? `${name} antwortet nicht. Versuche es später noch einmal.` : "Das hat nicht geklappt. Versuche es noch einmal.";
  const wait = waitOf(e.message);
  if (e.status === 401) return BAD_KEY;
  if (e.status === 402 || /check-?in/i.test(e.message)) return /check-?in/i.test(e.message) ? `${name} verlangt heute noch deine tägliche Anmeldung auf der Website. Danach geht es hier weiter.` : `Dein Konto bei ${name} hat kein Guthaben für dieses Modell.`;
  if (e.status === 403 || e.status === 404) return "Dieser Schlüssel darf das Modell nicht nutzen.";
  if (e.status === 413) return `Das ist zu viel auf einmal für dein Konto bei ${name}. Beginne ein neues Gespräch oder frag kürzer.`;
  if (e.status === 429) return `Dein Limit bei ${name} ist erreicht.${wait ? ` In etwa ${wait > 5400 ? `${Math.round(wait / 3600)} Stunden` : wait > 90 ? `${Math.round(wait / 60)} Minuten` : `${wait} Sekunden`} geht es weiter.` : " Versuche es später wieder."}`;
  return `${name} meldet einen Fehler (${e.status}). Versuche es gleich noch einmal.`;
};

/** Probiert einen Schlüssel aus, ohne etwas über die Person zu senden. Ergebnis ist der Grund, warum es nicht geht. */
export async function tryKey(id: ProviderId, key: string): Promise<string | null> {
  const p = PROVIDERS[id];
  try {
    const r = await sendTo({ model: p.model, max_tokens: 500, messages: [{ role: "user", content: "Antworte nur mit: OK" }] }, AbortSignal.timeout(30_000), p, key);
    const body = (await r.json().catch(() => null)) as { choices?: unknown[]; error?: { message?: string } } | null;
    if (!r.ok) throw new Failure(r.status, body?.error?.message ?? "");
    return body?.choices?.length ? null : `${p.name} hat nicht verständlich geantwortet.`;
  } catch (e) { return reasonOf(e, p); }
}

/** Eine einzelne Antwort als JSON, außerhalb des Gesprächs. Mit Schema kann Groq nicht stückweise antworten. Ist das Limit der Minute erreicht, wartet sie einmal. */
export async function complete(facts: string, task: string, schema: object, again = 2, model = freest()): Promise<string> {
  const { strict } = provider();
  const r = await sendTo({ model, ...extras("low"), ...(strict && { response_format: { type: "json_schema", json_schema: { name: "analyse", strict: true, schema } } }), messages: [{ role: "system", content: system(facts) }, { role: "user", content: strict ? task : `${task}\n\nAntworte nur mit einem JSON-Objekt nach diesem Schema, ohne Text davor oder danach:\n${JSON.stringify(schema)}` }] }, AbortSignal.timeout(strict ? 45_000 : 90_000));
  const body = (await r.json().catch(() => null)) as { choices?: { message?: { content?: string | null } }[]; error?: { message?: string; code?: string } } | null;
  if (!r.ok && filled(model, r.status, body?.error?.message ?? "")) {
    const next = freest(), pause = leftOf(next);
    if (!again || pause > 66) throw new Failure(429, `try again in ${pause}s`);
    if (pause) await new Promise((ok) => setTimeout(ok, pause * 1000));
    return complete(facts, task, schema, pause ? 0 : again - 1, next);
  }
  if (r.status === 400 && body?.error?.code === "json_validate_failed") return "";
  if (!r.ok) throw new Failure(r.status, body?.error?.message ?? "");
  const said = body?.choices?.[0]?.message?.content ?? "";
  // Ohne festes Schema steht oft noch etwas um das Objekt herum.
  return strict ? said : said.slice(Math.max(0, said.indexOf("{")), said.lastIndexOf("}") + 1);
}

const HIDDEN = ["Weiter", "Merken", "Vergessen"], pointsIn = (line: string) => line.split("|").map((x) => x.replace(/^[\s"„“*[-]+|[\s"“”*\]]+$/g, "")).filter((x) => x.length > 1);
/** Trennt Vorschläge und Gemerktes von der Antwort. Beim Mitlesen verschwindet auch ein erst halb angekommenes „Weiter:“. */
export function splitAnswer(raw: string): { text: string; next: string[]; learn: string[]; drop: string[] } {
  const found: Record<string, string[]> = { Weiter: [], Merken: [], Vergessen: [] }, lines = raw.split("\n"), keep: string[] = [];
  lines.forEach((line, i) => {
    const m = /^[ *_]*(Weiter|Merken|Vergessen)[ *_]*:[ *_]*(.*)$/.exec(line), last = line.trim();
    if (m) found[m[1]].push(...pointsIn(m[2])); else if (!(i === lines.length - 1 && last && HIDDEN.some((w) => `${w}:`.startsWith(last)))) keep.push(line);
  });
  const real = (x: string) => !/^(nichts|keine?s?|entfällt|-+)[.!]?$/i.test(x);
  const text = keep.length === lines.length ? raw : keep.join("\n").trimEnd(), open = asks(text);
  return { text, next: found.Weiter.filter((x, i, all) => x.length <= 60 && !swapped(x) && !EMPTY.test(x) && (open || REQUEST.test(x)) && all.indexOf(x) === i).slice(0, 3), learn: found.Merken.filter(real).slice(0, 4), drop: found.Vergessen.filter((x) => /^[a-z0-9]{4,12}$/.test(x)) };
}

/** Hängt an der Frage nach der Meinung zur offenen Seite. */
const OPINION = `Es geht um die Seite, die gerade offen ist. Sag deine ehrliche Meinung dazu. Zeile 1 sagt, was an genau diesen Werten auffällt. Dann "## Warum" mit ein bis zwei Punkten, was nach den Daten wahrscheinlich dahintersteckt, und "## Heute" mit ein bis zwei Punkten, was daraus folgt. Ist der Tag nach den Messwerten vorbei, heißt dieser Abschnitt "## Morgen". Zähl nicht auf, was ohnehin auf der Seite steht. Schließ mit einer kurzen Frage als eigener Zeile, wenn dir eine Angabe fehlt, die nur die Person kennt. Die drei Vorschläge sollen auch Antworten auf deine Frage sein können.`;

/** Hängt an der Bitte, eine Einordnung von der Seite auszuführen. */
const detail = ({ title, text }: Card) => `Auf der offenen Seite steht diese Einordnung: „${title}. ${text}“ Führ sie genauer aus, ohne sie zu wiederholen. Zeile 1 sagt, was sie für die Person konkret heißt. Dann "## Warum" mit zwei bis vier Punkten: welche Werte dahinterstehen, wie weit sie vom Üblichen der Person abweichen und was sie wahrscheinlich dorthin gebracht hat. Dann "## So gehst du vor" mit zwei bis drei Punkten samt Dauer, Pulszone oder Uhrzeit. Ist der Tag nach den Messwerten vorbei, geht es dort um die Nacht und morgen. Schließ nur mit einer Frage, wenn dir eine Angabe fehlt, die nur die Person kennt. Hier sind bis zu 170 Wörter in Ordnung.`;
/** So steht die Bitte im Gespräch. */
export const cardQuestion = (c: Card) => `Erklär mir das genauer: ${c.title}`;

/** Der feste Teil gilt eine Viertelstunde, damit Antworten kurz nacheinander auf demselben Stand beruhen und spätere die Uhrzeit und neue Werte kennen. */
const FRESH = 900_000;
const LOOK_NAMES: Record<string, string> = { tage: "Tageswerte", tag: "Ein Tag im Einzelnen", aktivitaeten: "Aktivitäten", tagebuch: "Tagebuch", gewicht: "Gewicht", bestwerte: "Bestwerte" };
function lookName(args: unknown) {
  const a = (args ?? {}) as Record<string, unknown>, day = (x: unknown) => (typeof x === "string" && /^\d{4}-\d\d-\d\d$/.test(x) ? dateShort(x) : null), from = day(a.von), to = day(a.bis);
  return `${LOOK_NAMES[String(a.was)] ?? "Tageswerte"}${from && to && from !== to ? `, ${from} bis ${to}` : from ?? to ? `, ${from && !to && a.was !== "tag" ? "ab " : ""}${from ?? to}` : ""}`;
}
export async function ask(question: string, source: Source, /** Die Frage nach seiner Meinung zur offenen Seite und die Bitte, eine Einordnung auszuführen, bekommen eine gegliederte Antwort. */ opinion = false, card?: Card) {
  if (chat.busy) return;
  const id = ++round, before = chat.turns, control = new AbortController(), { signal } = control;
  const begun = Date.now(), views: string[] = [];
  let text = "", learned: string[] = [], thought: number | undefined, model = freest();
  const show = (busy: boolean, note?: string, failed = false) => { if (id === round) { const { text: said, next } = splitAnswer(text); set({ turns: [...before, { who: "du", text: question, ...(opinion && { opinion }), ...(card && { card }) }, { who: "coach", text: said, next, note, failed, ...(learned.length && { learned }), ...(views.length && { looked: views }), ...(thought !== undefined && { thought }), ...(!busy && { at: Date.now() / 1000 }), ...(!busy && !failed && model === provider().spare && { spare: true }) }], busy }); if (!busy) { record(); set({}); } } };
  show(true);
  stop = () => control.abort();
  try {
    const { look, tool } = source;
    if (!prompt || Date.now() - built > FRESH || edits !== knowledgeEdits()) { prompt = system(source.facts()) + SHAPE + TALK + (look ? LOOK : "") + (source.learn ? REMEMBER : "") + NEXT; built = Date.now(); edits = knowledgeEdits(); }
    const asked: Message[] = [...history, { role: "user", content: question }], stamp = `(Gesendet um ${clock(Date.now() / 1000)} Uhr. ${card ? detail(card) : opinion ? OPINION : REPLY})`;
    let earlier = asked.slice(-MEMORY - 1, -1), looked: Message[] = [], able = !!look, looks = 0;
    const messages = (): Message[] => {
      // Ohne die Funktion steht das Nachgeschaute als Text bei der Frage.
      const found = able ? "" : looked.flatMap((m) => (m.role === "tool" ? [m.content] : [])).join("\n\n");
      return [{ role: "system", content: prompt }, ...earlier, { role: "user", content: `${question}${found && `\n\nDazu nachgeschaut:\n${found}`}\n\n${stamp}` }, ...(able ? looked : [])];
    };
    const send = async (again: boolean, waited = false, swaps = 0): Promise<Response> => {
      // Der Schlüssel gehört der Person am Gerät und geht nur an seinen Anbieter. Darum ist der Aufruf aus dem Browser hier vertretbar.
      const r = await sendTo({ model, stream: true, ...extras("medium"), messages: messages(), ...(able && tool && { tools: [tool], tool_choice: looks < LOOKS ? "auto" : "none" }) }, signal);
      if (r.ok) return r;
      const message = ((await r.json().catch(() => null)) as { error?: { message?: string } } | null)?.error?.message ?? "";
      // Zu viel auf einmal: Das Gespräch davor und lange Tabellen weichen zuerst.
      if (r.status === 413 && again && (earlier.length || looked.length)) { earlier = []; looked = looked.map((m) => (m.role === "tool" ? { ...m, content: m.content.slice(0, 1500) } : m)); return send(false, waited, swaps); }
      if (!filled(model, r.status, message)) throw new Failure(r.status, message);
      model = freest();
      const pause = leftOf(model);
      if (!pause && swaps < 2) return send(again, waited, swaps + 1);
      if (waited || pause > 66) throw new Failure(429, `try again in ${pause}s`);
      for (let left = pause; left > 0; left--) {
        show(true, `${providerName()} braucht eine kurze Pause. Die Antwort kommt in ${left} Sekunden.`);
        await new Promise((ok, no) => { const t = setTimeout(ok, 1000); signal.addEventListener("abort", () => { clearTimeout(t); no(signal.reason); }, { once: true }); });
      }
      show(true);
      return send(again, true, 2);
    };
    let end: string | undefined;
    for (;;) {
      const calls: Call[] = [];
      end = undefined;
      try {
        for await (const p of pieces((await send(true)).body!)) {
          if (p.end) end = p.end;
          for (const c of p.calls ?? []) { const x = (calls[c.index] ??= { id: "", type: "function", function: { name: "", arguments: "" } }); if (c.id) x.id = c.id; x.function.name += c.function?.name ?? ""; x.function.arguments += c.function?.arguments ?? ""; }
          if (p.text) { thought ??= Math.max(1, Math.round((Date.now() - begun) / 1000)); text += p.text; show(true); }
        }
      } catch (e) {
        // Manchmal misslingt dem Modell die Abfrage selbst. Dann antwortet es mit dem, was es schon weiß.
        if (!able || text.trim() || !(e instanceof Failure) || (e.status !== 400 && e.status !== 500)) throw e;
        able = false; continue;
      }
      if (id !== round) return;
      const wanted = calls.filter(Boolean), room = Math.max(600, LOOKED - looked.reduce((n, m) => n + (m.role === "tool" ? m.content.length : 0), 0));
      if (!wanted.length || !look) break;
      text = "";
      if (looks >= LOOKS) { if (!able) break; able = false; continue; }
      looks++;
      show(true, "Sieht in deinen Daten nach …");
      const found = wanted.map((c): Message => { let result; try { const args: unknown = JSON.parse(c.function.arguments || "{}"); result = look(args); views.push(lookName(args)); } catch { result = "Diese Abfrage war nicht lesbar."; } return { role: "tool", tool_call_id: c.id, content: result.slice(0, Math.floor(room / wanted.length)) }; });
      looked = [...looked, { role: "assistant", content: "", tool_calls: wanted }, ...found];
    }
    if (id !== round) return;
    if (!splitAnswer(text).text.trim() || !end) return show(false, text.trim() ? "Die Antwort ist unterwegs abgebrochen." : "Es kam keine Antwort.", true);
    history = [...asked, { role: "assistant", content: text }];
    if (source.learn && end !== "length") { const { learn: fresh, drop } = splitAnswer(text); forget(drop); learned = learn(fresh, dayKey(Date.now() / 1000)); }
    show(false, end === "length" ? "Die Antwort war zu lang und bricht hier ab." : undefined);
  } catch (e) {
    show(false, signal.aborted ? "Abgebrochen." : reasonOf(e), true);
  } finally { if (id === round) stop = null; }
}
/** Stellt die letzte Frage noch einmal, wenn sie gescheitert ist. */
export function askAgain(source: Source) {
  const [question, answer] = chat.turns.slice(-2);
  if (chat.busy) return;
  if (!answer?.failed) return;
  set({ turns: chat.turns.slice(0, -2), busy: false });
  void ask(question.text, source, question.opinion, question.card);
}
