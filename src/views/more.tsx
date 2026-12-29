import { useState, type ReactNode } from "react";
import { compareBackup, exportAll, importBackup, readBackup, type Backup } from "../lib/db";
import { clock, dayName, hours, num, span } from "../lib/format";
import { dayKey, type DayKey, type Profile } from "../lib/model";
import { maxHr, type Day } from "../lib/metrics";
import { hasProfile } from "../lib/profile";
import { forgetKey, loadKey, parseKey, saveKey } from "../key";
import { forgetStrap, hasBluetooth, IN_APP } from "../platform";
import { Confirm, primary, quiet, secondary, Section } from "../ui/parts";
import type { Step, StepId, useStrap } from "../use-strap";
import type { AppSettings } from "../lib/notices";
import { AppSection } from "./app-settings";
import { ZoneSettings } from "./zones";

const BLUEFY = "https://apps.apple.com/de/app/id1492822055";
const KEY_GUIDE = "https://gadgetbridge.org/basics/pairing/huami-xiaomi-server/#on-a-computer", KEY_TOOL = "https://codeberg.org/argrento/huami-token";
const link = "text-ink underline underline-offset-4";
const input = "min-h-12 w-full min-w-0 rounded-lg border border-field bg-ground px-3 text-base";
const STEPS: [StepId, string][] = [["radio", "Bluetooth"], ["login", "Anmeldung"], ["battery", "Akku"], ["pulse", "Live-Puls"], ["night", "Letzte Nacht"]];
const STATE_TEXT: Record<Step["state"], string> = { idle: "Offen", busy: "Läuft", ok: "Klappt", bad: "Klappt nicht" };

async function copy(text: string) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* älterer Weg */ }
  const area = document.createElement("textarea");
  area.value = text;
  area.readOnly = true;
  area.className = "fixed top-0 opacity-0";
  document.body.append(area);
  area.select();
  const ok = document.execCommand("copy");
  area.remove();
  return ok;
}
function CopyButton({ text, label }: { text: string; label: string }) {
  const [state, setState] = useState("");
  return <button type="button" className={secondary} onClick={async () => { setState((await copy(text)) ? "Kopiert" : "Kopieren geht hier nicht"); setTimeout(() => setState(""), 2000); }}><span aria-live="polite">{state || label}</span></button>;
}

type Props = { app: AppSettings; setApp: (a: AppSettings) => void; days: Map<DayKey, Day>; strap: ReturnType<typeof useStrap>; syncing: string | null; sync: () => void; profile: Profile; setProfile: (p: Profile) => void; demo: boolean; setDemo: (v: boolean) => void; reload: () => Promise<void>; onConnect: () => void; onDisconnect: () => void };
export function More({ app, setApp, days, strap, syncing, sync, profile, setProfile, demo, setDemo, reload, onConnect, onDisconnect }: Props) {
  const [text, setText] = useState(loadKey), [saved, setSaved] = useState(() => loadKey() !== ""), [visible, setVisible] = useState(false), [keyError, setKeyError] = useState(""), [loaded, setLoaded] = useState(0);
  const off = strap.phase === "off", supported = hasBluetooth();
  const connect = (all: boolean) => {
    const key = parseKey(text);
    if (!key) return setKeyError("Der Schlüssel besteht aus 32 Zeichen, nur 0 bis 9 und a bis f. Ein 0x davor stört nicht.");
    setKeyError("");
    onConnect();
    void strap.connect(key, all, () => setSaved(saveKey(key)));
  };
  return (
    <>
      <h1 className="mt-2 text-2xl font-medium">Strap und Einstellungen</h1>

      {!supported && (
        <Section title="Dieser Browser kann kein Bluetooth">
          <p className="text-soft">Auf dem iPhone geht es mit der App Bluefy, am Computer mit Chrome. Aktivitäten mit GPS und die Beispieldaten funktionieren auch hier.</p>
          <div className="mt-4 flex flex-wrap gap-3"><a className={primary} href={BLUEFY}>Bluefy laden</a><CopyButton text={location.href.split("#")[0]} label="Adresse kopieren" /></div>
        </Section>
      )}

      {supported && off && (
        <Section title="Strap verbinden">
          <form onSubmit={(e) => { e.preventDefault(); connect(false); }}>
            <label htmlFor="key" className="font-medium">Schlüssel des Straps</label>
            <div className="mt-2 flex gap-2">
              <input id="key" type={visible ? "text" : "password"} value={text} onChange={(e) => { setText(e.target.value); setKeyError(""); }} autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} aria-invalid={!!keyError} aria-describedby="key-help" className={`${input} font-mono`} />
              <button type="button" className={secondary} aria-pressed={visible} onClick={() => setVisible(!visible)}>{visible ? "Verbergen" : "Zeigen"}</button>
            </div>
            <p id="key-help" className={`mt-2 text-sm ${keyError ? "text-bad" : "text-soft"}`} role={keyError ? "alert" : undefined}>{keyError || <>{IN_APP ? "Er bleibt auf diesem iPhone." : "Er bleibt in diesem Browser."}</>}</p>
            <details className="mt-3 rounded-2xl bg-panel p-4"><summary className="cursor-pointer font-medium">So liest du den Schlüssel aus</summary>
              <p className="mt-3 text-soft">Das geht einmalig am Computer mit dem freien Programm huami-token.</p>
              <ol className="mt-3 list-decimal space-y-2 pl-5 text-soft marker:text-ink">
                <li>Kopple den Strap in Zepp und synchronisiere ihn einmal. Dein Konto braucht eine Anmeldung mit E-Mail und Passwort.</li>
                <li>Installiere <a className={link} href={KEY_TOOL} target="_blank" rel="noreferrer">huami-token</a> nach der Anleitung dort.</li>
                <li>Starte es im Terminal mit <code className="mt-1 block font-mono text-sm text-ink select-text">{["huami-token", "--method amazfit", "--email DEINE-MAIL", "--password DEIN-PASSWORT", "--bt_keys"].map((part) => <span key={part}><span className="whitespace-nowrap">{part}</span> </span>)}</code></li>
                <li>Hinter „Key“ steht der Schlüssel. Trag ihn oben ein.</li>
                <li>Entkopple den Strap danach nicht in Zepp, sonst gilt der Schlüssel nicht mehr.</li>
              </ol>
              <p className="mt-3 text-sm text-soft">Ausführlicher, auf Englisch: <a className={link} href={KEY_GUIDE} target="_blank" rel="noreferrer">Gadgetbridge</a></p>
            </details>
            {saved && <div className="mt-1"><Confirm className={`${quiet} text-sm`} label="Gespeicherten Schlüssel löschen" question="Schlüssel wirklich löschen? Ohne ihn verbindet sich der Strap nicht, und neu auslesen geht nur am Computer." yes="Löschen" run={() => { forgetKey(); forgetStrap(); setText(""); setSaved(false); }} /></div>}
            <p className="mt-4 text-soft">Beende Zepp vorher ganz und trage den Strap oder halte ihn ans iPhone.</p>
            {strap.error && <p role="alert" className="mt-4 text-bad">{strap.error}</p>}
            <div className="mt-5 flex flex-wrap gap-3"><button type="submit" className={primary}>Verbinden</button><button type="button" className={secondary} onClick={() => connect(true)}>Alle Geräte zeigen</button></div>
          </form>
        </Section>
      )}

      {supported && (!off || strap.steps.radio.state !== "idle") && (
        <Section title="Verbindung">
          {strap.phase === "choosing" && <p className="mb-3 text-soft" role="status">Suche den Strap …</p>}
          {strap.phase === "on" && <p className="mb-3 text-soft" role="status">{syncing ? `Hole ${syncing} …` : strap.bpm ? `Puls ${strap.bpm} bpm` : "Verbunden"}</p>}
          <ol className="divide-y divide-line rounded-2xl bg-panel px-4 py-1" aria-live="polite">
            {STEPS.map(([id, name]) => { const s = strap.steps[id]; return (
              <li key={id} className="py-3"><div className="flex justify-between gap-4"><span>{name}</span><span className={s.state === "ok" ? "font-semibold text-gut" : s.state === "bad" ? "font-semibold text-bad" : "text-soft"}>{STATE_TEXT[s.state]}</span></div>{s.note && <p className="mt-1 text-sm text-soft">{s.note}</p>}</li>
            ); })}
          </ol>
          {strap.phase === "on" && <div className="mt-4 flex flex-wrap gap-3"><button type="button" className={secondary} disabled={!!syncing || strap.steps.night.state === "busy" || strap.steps.night.state === "idle"} onClick={sync}>Jetzt abrufen</button><button type="button" className={secondary} onClick={() => { onDisconnect(); strap.disconnect(); }}>Trennen</button></div>}
        </Section>
      )}

      {IN_APP && <AppSection app={app} setApp={setApp} />}
      <ProfileForm key={loaded} profile={profile} setProfile={setProfile} />
      <ZoneSettings profile={profile} setProfile={setProfile} />
      <DataTools demo={demo} setDemo={setDemo} reload={reload} profile={profile} setProfile={(p) => { setProfile(p); setLoaded(loaded + 1); }} />

      <Section title="Werte vergleichen">
        <p className="mb-3 text-sm text-soft">Stimmt etwas nicht mit Zepp überein? Hier kopierst du die Werte der letzten zehn Tage als Text. Er enthält deine Messwerte, schick ihn nur, wem du willst.</p>
        <CopyButton text={compare(days)} label="Werte kopieren" />
      </Section>

      {strap.log.length > 0 && (
        <Section title="Protokoll">
          <p className="mb-3 text-sm text-soft">Enthält weder Schlüssel noch Seriennummer oder Messwerte. Klappt etwas nicht, hilft es bei der Fehlersuche.</p>
          <CopyButton text={strap.log.join("\n")} label="Protokoll kopieren" />
          <pre className="mt-3 max-h-72 overflow-auto rounded-xl bg-panel p-3 text-xs break-words whitespace-pre-wrap select-text">{strap.log.join("\n")}</pre>
        </Section>
      )}
    </>
  );
}

/** Die letzten zehn Tage in Textform, mit dem, was der Strap selbst gemeldet hat. */
function compare(days: Map<DayKey, Day>) {
  const v = (x: number | null | undefined, digits = 0) => (x == null ? "–" : num(x, digits));
  return ["Tag | Schlaf von–bis | geschlafen/Bedarf | wach | Schlafwert (Strap) | HRV | Ruhepuls | Ø Puls Nacht | Erholung (Strap) | Belastung",
    ...[...days.values()].slice(-10).map((d) => { const s = d.sleep; return `${d.key} | ${s ? `${clock(s.night.start)}–${clock(s.night.end)} | ${hours(s.asleep)}/${hours(d.need)} | ${hours(s.awake)} | ${v(d.sleepScore)} (${v(s.night.score)}) | ${v(s.hrv)} | ${v(s.rhr)} | ${v(s.night.heartRate)}` : "– | – | – | – | – | – | –"} | ${v(d.recovery?.score)} (${v(d.strapScore)}) | ${v(d.strain, 1)}`; })].join("\n");
}

const Field = ({ label, note, bad = false, children }: { label: string; note?: string; bad?: boolean; children: ReactNode }) => <label className="block"><span className="mb-1.5 block font-medium">{label}</span>{children}{note && <span role={bad ? "alert" : undefined} className={`mt-1 block text-sm ${bad ? "text-bad" : "text-soft"}`}>{note}</span>}</label>;
function NumberField({ label, note, value, min, max, onChange }: { label: string; note?: string; value: number | null; min: number; max: number; onChange: (v: number | null) => void }) {
  const [text, setText] = useState(value === null ? "" : String(value));
  const n = Number(text.replace(",", ".")), bad = text.trim() !== "" && !(n >= min && n <= max);
  return <Field label={label} bad={bad} note={bad ? `Nicht übernommen, erlaubt ist ${min} bis ${max}.` : note}><input inputMode="decimal" className={input} value={text} aria-invalid={bad} onChange={(e) => { const t = e.target.value, v = Number(t.replace(",", ".")); setText(t); if (!t.trim()) onChange(null); else if (v >= min && v <= max) onChange(v); }} /></Field>;
}
function ProfileForm({ profile: p, setProfile }: { profile: Profile; setProfile: (p: Profile) => void }) {
  return (
    <Section title="Dein Profil">
      <p className="mb-4 text-soft">Damit werden Pulszonen, Belastung und Energie genauer. Alles ist freiwillig.</p>
      <div className="grid grid-cols-2 gap-4">
        <NumberField label="Alter" value={p.age} min={12} max={100} onChange={(age) => setProfile({ ...p, age })} />
        <NumberField label="Gewicht in kg" value={p.weight} min={30} max={250} onChange={(weight) => setProfile({ ...p, weight })} />
        <Field label="Geschlecht"><select className={input} value={p.sex ?? ""} onChange={(e) => setProfile({ ...p, sex: (e.target.value || null) as Profile["sex"] })}><option value="">Keine Angabe</option><option value="w">Weiblich</option><option value="m">Männlich</option></select></Field>
        <Field label="Schlafziel"><select className={input} value={p.sleepGoal} onChange={(e) => setProfile({ ...p, sleepGoal: Number(e.target.value) })}>{[420, 450, 480, 510, 540].map((m) => <option key={m} value={m}>{span(m)}</option>)}</select></Field>
        <div className="col-span-2"><NumberField label="Höchster Puls" value={p.maxHr} min={120} max={230} note={p.maxHr ? "Gemessener Wert" : `Leer lassen, wenn du ihn nicht kennst. Dann gilt ${maxHr({ ...p, maxHr: null })}.`} onChange={(v) => setProfile({ ...p, maxHr: v })} /></div>
      </div>
    </Section>
  );
}

type Pending = { backup: Backup; fresh: Awaited<ReturnType<typeof compareBackup>>; profile: boolean };
const many = (n: number, one: string, more: string) => `${num(n)} ${n === 1 ? one : more}`;
function DataTools({ demo, setDemo, reload, profile, setProfile }: { demo: boolean; setDemo: (v: boolean) => void; reload: () => Promise<void>; profile: Profile; setProfile: (p: Profile) => void }) {
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null), [pending, setPending] = useState<Pending | null>(null);
  const save = async () => {
    try {
      const file = new File([await exportAll(profile)], `pulswerk-${dayKey(Date.now() / 1000)}.json`, { type: "application/json" });
      if (navigator.canShare?.({ files: [file] })) return void (await navigator.share({ files: [file] }));
      const a = document.createElement("a"), url = URL.createObjectURL(file);
      a.href = url; a.download = file.name; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) {
      if ((e as Error).name !== "AbortError") setNote({ text: "Die Sicherung ließ sich nicht erstellen.", bad: true });
    }
  };
  const load = async (file?: File) => {
    if (!file) return;
    setNote(null);
    try { const backup = readBackup(await file.text()); setPending({ backup, fresh: await compareBackup(backup), profile: !!backup.profile && !hasProfile() }); }
    catch (e) { setPending(null); setNote({ text: e instanceof Error ? e.message : "Das hat nicht geklappt.", bad: true }); }
  };
  const take = async (p: Pending) => {
    try { await importBackup(p.backup); await reload(); if (p.profile && p.backup.profile) setProfile(p.backup.profile); setPending(null); setNote({ text: "Sicherung übernommen." }); }
    catch { setNote({ text: "Die Sicherung ließ sich nicht speichern. Es wurde nichts übernommen.", bad: true }); }
  };
  return (
    <Section title="Deine Daten">
      <p className="text-soft">Deine Werte liegen nur {IN_APP ? "in dieser App" : "in diesem Browser"}. {IN_APP ? "Löschst du die App" : "Löschst du die Browserdaten"}, sind sie weg. Sichere sie darum ab und zu als Datei.</p>
      <p className="mt-2 text-soft">Zwei Dinge gehen nach außen: Fragen an den Coach schicken Tageswerte an Groq, wenn du ihn einschaltest. Satellitenkarten lädt Esri und sieht dabei, welchen Ausschnitt du ansiehst.</p>
      <div className="mt-4 flex flex-wrap gap-3">
        <button type="button" className={secondary} onClick={() => void save()}>Sicherung speichern</button>
        <label className={`${secondary} cursor-pointer focus-within:outline-2`}>Sicherung laden<input type="file" accept="application/json,.json" className="sr-only" onChange={(e) => { void load(e.target.files?.[0]); e.target.value = ""; }} /></label>
        <button type="button" className={secondary} aria-pressed={demo} onClick={() => setDemo(!demo)}>{demo ? "Beispieldaten ausblenden" : "Beispieldaten ansehen"}</button>
      </div>
      <p className="mt-3 text-sm text-soft">In der Sicherung stecken alle Messwerte, Aktivitäten, das Tagebuch, dein Profil, Zonen und Ziele. Der Schlüssel des Straps und der des Coachs fehlen absichtlich, heb sie getrennt auf.</p>
      {pending && (
        <div className="mt-4 rounded-2xl bg-panel p-4" role="group" aria-label="Sicherung laden">
          <h3 className="font-medium">Sicherung {pending.backup.created ? `vom ${dayName(dayKey(pending.backup.created)).replace(/^(Heute|Gestern)$/, (d) => (d === "Heute" ? "heutigen Tag" : "gestrigen Tag"))}, ${clock(pending.backup.created)} Uhr` : "ohne Datum"}</h3>
          <p className="mt-1 text-soft">Sie enthält {many(pending.backup.nights.length, "Nacht", "Nächte")} und {many(pending.backup.workouts.length, "Aktivität", "Aktivitäten")}. {pending.fresh.nights || pending.fresh.workouts ? `Neu für dieses Gerät: ${many(pending.fresh.nights, "Nacht", "Nächte")} und ${many(pending.fresh.workouts, "Aktivität", "Aktivitäten")}, auch solche, die du hier gelöscht hast.` : "Nächte und Aktivitäten sind hier schon alle da."} Was schon hier liegt, bleibt unverändert.</p>
          {pending.backup.profile && <label className="mt-3 flex min-h-11 items-center gap-3"><input type="checkbox" className="size-5 shrink-0" checked={pending.profile} onChange={(e) => setPending({ ...pending, profile: e.target.checked })} />Profil, Zonen und Ziele aus der Sicherung nehmen</label>}
          <div className="mt-3 flex flex-wrap gap-2"><button type="button" className={primary} onClick={() => void take(pending)}>Übernehmen</button><button type="button" className={secondary} onClick={() => setPending(null)}>Abbrechen</button></div>
        </div>
      )}
      {note && <p role={note.bad ? "alert" : "status"} className={`mt-3 ${note.bad ? "text-bad" : "text-soft"}`}>{note.text}</p>}
    </Section>
  );
}
