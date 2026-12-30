import { useState } from "react";
import { connect, cut, leftOut, loadLink, send, setWalks, trainingsOf } from "../lib/bridge";
import { clock, dayName } from "../lib/format";
import { loadMeals, mealsMissed } from "../lib/meals";
import type { Day } from "../lib/metrics";
import { dayKey, type Weights } from "../lib/model";
import { Confirm, secondary, Section, Toggle } from "../ui/parts";

export function BridgeSection({ days, weights, demo }: { weights: Weights; days: Map<string, Day>; demo: boolean }) {
  const [link, setLink] = useState(loadLink), [busy, setBusy] = useState(false), [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const there = link && !demo ? trainingsOf(days.values(), link).length : 0, eaten = link && !demo ? loadMeals() : null, food = Object.keys(eaten?.meals ?? {}).length, out = link && !demo ? leftOut(days.values(), link) : null;
  const run = async (job: () => Promise<unknown>, failed: string) => {
    setBusy(true); setNote(null);
    try { await job(); } catch { setNote({ text: failed, bad: true }); }
    setLink(loadLink()); setBusy(false);
  };
  const copy = () => navigator.clipboard.writeText(link!.code).then(() => setNote({ text: "Code kopiert." }), () => setNote({ text: "Kopieren ging nicht. Markiere den Code und kopiere ihn von Hand.", bad: true }));
  return (
    <Section title="Tagwaage">
      <p className="text-soft">Trägt deine Aktivitäten von selbst in dein Kalorientagebuch ein: Name, Beginn, Dauer und Kalorien. Auch dein Gewicht geht mit. Zurück kommen Antworten fürs Tagebuch, etwa zu Koffein, Fleisch, Zucker oder Kaloriendefizit.</p>
      {!link ? <button type="button" className={`${secondary} mt-4`} disabled={busy || demo} onClick={() => void run(() => connect(days.values(), weights), "Keine Verbindung zum Zwischenspeicher. Prüfe das Internet und versuche es noch einmal.")}>{busy ? "Verbinde …" : "Verbinden"}</button> : (
        <div className="mt-4 rounded-2xl bg-panel p-4">
          <p className="text-sm text-soft">Code für Tagwaage</p>
          <p className="mt-1 font-medium break-all select-text">{link.code}</p>
          {!demo && !food && <p className="mt-2 text-pretty">Füge den Code in Tagwaage unter Einstellungen, Sport ein. Danach kommt dein Essen von selbst, sobald du Tagwaage öffnest.</p>}
          <p className="mt-2 text-sm text-soft">{link.at ? `Zuletzt geschickt: ${dayName(dayKey(link.at))}, ${clock(link.at)} Uhr` : "Noch nichts geschickt"}</p>
          {!demo && <p className="mt-1 text-sm text-soft">{there ? `Dabei: ${there} ${there === 1 ? "Aktivität" : "Aktivitäten"}` : "Noch keine Aktivität seit dem Koppeln"}</p>}
          {!demo && <p className="mt-1 text-sm text-soft">{food ? `Essen fürs Tagebuch: ${food} ${food === 1 ? "Tag" : "Tage"}, geholt: ${dayName(dayKey(eaten!.at))}, ${clock(eaten!.at)} Uhr` : "Noch kein Essen aus Tagwaage"}</p>}
          {!demo && mealsMissed() && <p className="mt-1 text-sm text-warm">Das Essen ließ sich zuletzt nicht holen. Pulswerk versucht es beim nächsten Öffnen wieder.</p>}
          {!!out?.short && <p className="mt-1 text-sm text-soft">Nicht dabei: {out.short} unter einer Minute</p>}
          {!!out?.bare && <p className="mt-1 text-sm text-soft">Nicht dabei: {out.bare} ohne Kalorien. Dafür braucht es Puls sowie Alter, Gewicht und Geschlecht im Profil.</p>}
          <Toggle label="Auch Gehen" on={link.walks} change={(on) => { setLink(setWalks(on)); if (!demo) void run(() => send(days.values(), weights), "Noch nicht geschickt. Das holt Pulswerk beim nächsten Öffnen nach."); }} />
          <div className="mt-2 flex flex-wrap gap-3"><button type="button" className={secondary} onClick={() => void copy()}>Code kopieren</button><Confirm label="Trennen" question="Verbindung trennen? Der Code gilt dann nicht mehr. Antworten aus Tagwaage bleiben nur an Tagen, an denen du das Tagebuch gespeichert hast." yes="Trennen" no="Verbunden lassen" run={() => void run(cut, "Getrennt. Das letzte Paket ließ sich im Zwischenspeicher nicht löschen.")} /></div>
        </div>
      )}
      {demo && !link && <p className="mt-3 text-sm text-soft">Schalte zuerst die Beispieldaten aus.</p>}
      {note && <p role={note.bad ? "alert" : "status"} className={`mt-3 ${note.bad ? "text-bad" : "text-soft"}`}>{note.text}</p>}
    </Section>
  );
}
