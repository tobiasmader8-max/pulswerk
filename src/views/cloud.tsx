import { useState } from "react";
import { CloudError, grouped, joinCloud, leaveCloud, loadCloud, readPassword, syncCloud, type Applied } from "../lib/cloud";
import { clock, dayName } from "../lib/format";
import { dayKey } from "../lib/model";
import { Confirm, primary, secondary, Section } from "../ui/parts";

/** Meldung zu einem Fehler. Was genau schiefging, steht nur bei eigenen Meldungen fest. */
export const cloudText = (e: unknown) => (e instanceof CloudError ? e.message : "Der Abgleich hat nicht geklappt. Prüfe das Internet. Pulswerk versucht es beim nächsten Öffnen wieder.");

export function CloudSection({ turned, applied, demo, failed }: { /** Eingeschaltet oder ausgeschaltet. */ turned: (on: boolean) => void; applied: Applied; demo: boolean; /** Vom letzten Abgleich im Hintergrund. */ failed: string }) {
  const [cloud, setCloud] = useState(loadCloud), [busy, setBusy] = useState(""), [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null), [open, setOpen] = useState(false), [shown, setShown] = useState(false), [text, setText] = useState("");
  const run = async (what: string, job: () => Promise<unknown>, done: string) => {
    setBusy(what); setNote(null);
    try { await job(); setNote({ text: done }); return true; } catch (e) { setNote({ text: cloudText(e), bad: true }); return false; } finally { setCloud(loadCloud()); turned(!!loadCloud()); setBusy(""); }
  };
  const start = async () => { setShown(true); await run("start", () => joinCloud(null, applied), "Alles ist online gesichert. Speichere jetzt dein Passwort."); };
  const join = async () => {
    const code = readPassword(text);
    if (!code) return setNote({ text: "Das Passwort hat 20 Zeichen, nur Buchstaben und Ziffern. Trennstriche sind egal.", bad: true });
    if (await run("join", () => joinCloud(code, applied), "Verbunden. Deine Daten sind auf diesem Gerät.")) { setText(""); setOpen(false); }
  };
  const copy = () => navigator.clipboard.writeText(grouped(cloud!.code)).then(() => setNote({ text: "Passwort kopiert." }), () => setNote({ text: "Kopieren ging nicht. Zeig das Passwort an und schreib es ab.", bad: true }));
  const live = loadCloud(), trouble = note ?? (failed ? { text: failed, bad: true } : null);
  return (
    <Section title="Online-Abgleich">
      <p className="text-soft">Hält deine Daten auf allen Geräten gleich und sichert sie im Netz. Sie werden vorher auf deinem Gerät verschlüsselt, lesen kann sie nur, wer dein Passwort hat.</p>
      {!cloud || !live ? (
        <>
          <div className="mt-4 flex flex-wrap gap-3">
            <button type="button" className={primary} disabled={!!busy || demo} onClick={() => void start()}>{busy === "start" ? "Wird gesichert …" : "Einschalten"}</button>
            {!open && <button type="button" className={secondary} disabled={!!busy || demo} onClick={() => setOpen(true)}>Ich habe ein Passwort</button>}
          </div>
          {open && (
            <form className="mt-4 rounded-2xl bg-panel p-4" onSubmit={(e) => { e.preventDefault(); void join(); }}>
              <label className="block text-sm text-soft" htmlFor="abgleich-passwort">Passwort vom anderen Gerät</label>
              <input id="abgleich-passwort" value={text} onChange={(e) => setText(e.target.value)} autoFocus autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} className="mt-1 h-12 w-full rounded-xl bg-field px-3 font-mono" />
              <div className="mt-3 flex flex-wrap gap-2"><button type="submit" className={primary} disabled={!!busy || !text.trim()}>{busy === "join" ? "Wird geladen …" : "Verbinden"}</button><button type="button" className={secondary} disabled={!!busy} onClick={() => { setOpen(false); setText(""); setNote(null); }}>Abbrechen</button></div>
            </form>
          )}
        </>
      ) : (
        <div className="mt-4 rounded-2xl bg-panel p-4">
          <p className="text-sm text-soft">Dein Passwort</p>
          <p className="mt-1 font-mono text-base break-all select-text">{shown ? grouped(live.code) : <span aria-label="Verborgen">•••••-•••••-•••••-•••••</span>}</p>
          <p className="mt-2 text-sm text-pretty text-soft">Bewahre es in deiner Passwörter-App auf. Gehen alle Geräte verloren, kommst du nur damit an deine Daten.</p>
          <div className="mt-3 flex flex-wrap gap-2"><button type="button" className={secondary} onClick={() => setShown(!shown)}>{shown ? "Verbergen" : "Anzeigen"}</button><button type="button" className={secondary} onClick={() => void copy()}>Kopieren</button></div>
          <p className="mt-4 text-sm text-soft">{live.at ? `Zuletzt abgeglichen: ${dayName(dayKey(live.at))}, ${clock(live.at)} Uhr` : "Noch nicht vollständig abgeglichen"}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className={secondary} disabled={!!busy || demo} onClick={() => void run("sync", () => syncCloud(applied), "Alles abgeglichen.")}>{busy === "sync" ? "Läuft …" : "Jetzt abgleichen"}</button>
            <Confirm label="Ausschalten" question="Abgleich auf diesem Gerät ausschalten? Hier und online bleibt alles, aber neue Werte gehen nicht mehr hin und her. Merk dir vorher dein Passwort." yes="Ausschalten" no="Anlassen" run={() => { setShown(false); void run("aus", () => leaveCloud(false), "Der Abgleich ist hier aus."); }} />
            <Confirm label="Online löschen" question="Alle Online-Daten löschen? Auf deinen Geräten bleibt alles, der Abgleich endet auf allen." yes="Löschen" run={() => { setShown(false); void run("weg", () => leaveCloud(true), "Die Online-Daten sind gelöscht."); }} />
          </div>
        </div>
      )}
      {demo && <p className="mt-3 text-sm text-soft">Schalte zuerst die Beispieldaten aus.</p>}
      {trouble && <p role={trouble.bad ? "alert" : "status"} className={`mt-3 ${trouble.bad ? "text-bad" : "text-soft"}`}>{trouble.text}</p>}
    </Section>
  );
}
