import { useState, type ReactNode } from "react";
import { exportAll, importAll } from "../lib/db";
import { clock, hours, num } from "../lib/format";
import { dayKey, type DayKey, type Profile } from "../lib/model";
import { maxHr, type Day } from "../lib/metrics";
import { forgetKey, loadKey, parseKey, saveKey } from "../key";
import { forgetStrap, hasBluetooth, IN_APP } from "../platform";
import { primary, quiet, secondary, Section } from "../ui/parts";
import type { Step, StepId, useStrap } from "../use-strap";
import { ZoneSettings } from "./zones";

const BLUEFY = "https://apps.apple.com/de/app/id1492822055";
const KEY_GUIDE = "https://gadgetbridge.org/basics/pairing/huami-xiaomi-server/#on-a-computer";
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

type Props = { days: Map<DayKey, Day>; strap: ReturnType<typeof useStrap>; syncing: string | null; sync: () => void; profile: Profile; setProfile: (p: Profile) => void; demo: boolean; setDemo: (v: boolean) => void; reload: () => Promise<void>; onConnect: () => void; onDisconnect: () => void };
export function More({ days, strap, syncing, sync, profile, setProfile, demo, setDemo, reload, onConnect, onDisconnect }: Props) {
  const [text, setText] = useState(loadKey), [saved, setSaved] = useState(() => loadKey() !== ""), [visible, setVisible] = useState(false), [keyError, setKeyError] = useState("");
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
            <p id="key-help" className={`mt-2 text-sm ${keyError ? "text-bad" : "text-soft"}`} role={keyError ? "alert" : undefined}>{keyError || <>{IN_APP ? "Er bleibt auf diesem iPhone." : "Er bleibt in diesem Browser."} <a className={link} href={KEY_GUIDE}>So liest du ihn aus</a></>}</p>
            {saved && <button type="button" className={`${quiet} text-sm`} onClick={() => { forgetKey(); forgetStrap(); setText(""); setSaved(false); }}>Gespeicherten Schlüssel löschen</button>}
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

      <ProfileForm profile={profile} setProfile={setProfile} />
      <ZoneSettings profile={profile} setProfile={setProfile} />
      <DataTools demo={demo} setDemo={setDemo} reload={reload} />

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

const Field = ({ label, note, children }: { label: string; note?: string; children: ReactNode }) => <label className="block"><span className="mb-1.5 block font-medium">{label}</span>{children}{note && <span className="mt-1 block text-sm text-soft">{note}</span>}</label>;
function NumberField({ label, note, value, min, max, onChange }: { label: string; note?: string; value: number | null; min: number; max: number; onChange: (v: number | null) => void }) {
  const [text, setText] = useState(value === null ? "" : String(value));
  const n = Number(text.replace(",", ".")), bad = text.trim() !== "" && !(n >= min && n <= max);
  return <Field label={label} note={bad ? `Zwischen ${min} und ${max}` : note}><input inputMode="decimal" className={input} value={text} aria-invalid={bad} onChange={(e) => { const t = e.target.value, v = Number(t.replace(",", ".")); setText(t); if (!t.trim()) onChange(null); else if (v >= min && v <= max) onChange(v); }} /></Field>;
}
function ProfileForm({ profile: p, setProfile }: { profile: Profile; setProfile: (p: Profile) => void }) {
  return (
    <Section title="Dein Profil">
      <p className="mb-4 text-soft">Damit werden Pulszonen, Belastung und Energie genauer. Alles ist freiwillig.</p>
      <div className="grid grid-cols-2 gap-4">
        <NumberField label="Alter" value={p.age} min={12} max={100} onChange={(age) => setProfile({ ...p, age })} />
        <NumberField label="Gewicht in kg" value={p.weight} min={30} max={250} onChange={(weight) => setProfile({ ...p, weight })} />
        <Field label="Geschlecht"><select className={input} value={p.sex ?? ""} onChange={(e) => setProfile({ ...p, sex: (e.target.value || null) as Profile["sex"] })}><option value="">Keine Angabe</option><option value="w">Weiblich</option><option value="m">Männlich</option></select></Field>
        <Field label="Schlafziel"><select className={input} value={p.sleepGoal} onChange={(e) => setProfile({ ...p, sleepGoal: Number(e.target.value) })}>{[420, 450, 480, 510, 540].map((m) => <option key={m} value={m}>{Math.floor(m / 60)} h{m % 60 ? ` ${m % 60} min` : ""}</option>)}</select></Field>
        <div className="col-span-2"><NumberField label="Höchster Puls" value={p.maxHr} min={120} max={230} note={p.maxHr ? "Gemessener Wert" : `Leer lassen, wenn du ihn nicht kennst. Dann gilt ${maxHr({ ...p, maxHr: null })}.`} onChange={(v) => setProfile({ ...p, maxHr: v })} /></div>
      </div>
    </Section>
  );
}

function DataTools({ demo, setDemo, reload }: { demo: boolean; setDemo: (v: boolean) => void; reload: () => Promise<void> }) {
  const [note, setNote] = useState("");
  const save = async () => {
    try {
      const file = new File([await exportAll()], `pulswerk-${dayKey(Date.now() / 1000)}.json`, { type: "application/json" });
      if (navigator.canShare?.({ files: [file] })) return void (await navigator.share({ files: [file] }));
      const a = document.createElement("a"), url = URL.createObjectURL(file);
      a.href = url; a.download = file.name; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) {
      if ((e as Error).name !== "AbortError") setNote("Die Sicherung ließ sich nicht erstellen.");
    }
  };
  const load = async (file?: File) => {
    if (!file) return;
    try { await importAll(await file.text()); await reload(); setNote("Sicherung übernommen."); } catch (e) { setNote(e instanceof Error ? e.message : "Das hat nicht geklappt."); }
  };
  return (
    <Section title="Deine Daten">
      <p className="text-soft">Alles liegt in diesem Browser. Nur wenn du den Coach einschaltest, gehen Tageswerte an Anthropic. Löscht du dessen Daten, ist es weg. Sichere es darum ab und zu als Datei.</p>
      <div className="mt-4 flex flex-wrap gap-3">
        <button type="button" className={secondary} onClick={() => void save()}>Sicherung speichern</button>
        <label className={`${secondary} cursor-pointer focus-within:outline-2`}>Sicherung laden<input type="file" accept="application/json,.json" className="sr-only" onChange={(e) => { void load(e.target.files?.[0]); e.target.value = ""; }} /></label>
        <button type="button" className={secondary} aria-pressed={demo} onClick={() => setDemo(!demo)}>{demo ? "Beispieldaten ausblenden" : "Beispieldaten ansehen"}</button>
      </div>
      {note && <p role="status" className="mt-3 text-soft">{note}</p>}
    </Section>
  );
}
