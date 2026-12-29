import { useEffect, useRef, useState, type ReactNode } from "react";
import { forgetKey, loadKey, parseKey, saveKey } from "./key";
import { forgetStrap, hasBluetooth, IN_APP, knownStrap } from "./platform";
import type { Night, StageKind } from "./strap/history";
import { useStrap, type Step, type StepId } from "./use-strap";

const BLUEFY = "https://apps.apple.com/de/app/id1492822055";
const KEY_GUIDE = "https://gadgetbridge.org/basics/pairing/huami-xiaomi-server/#on-a-computer";

const button = "min-h-12 rounded-lg px-5 font-semibold disabled:opacity-50";
const primary = `${button} bg-accent text-on-accent`;
const secondary = `${button} border border-field`;
const link = "text-accent underline underline-offset-4";

const STEPS: [StepId, string][] = [["radio", "Bluetooth"], ["login", "Anmeldung"], ["battery", "Akku"], ["pulse", "Live-Puls"], ["night", "Letzte Nacht"]];
const STATE_TEXT: Record<Step["state"], string> = { idle: "Offen", busy: "Läuft", ok: "Klappt", bad: "Klappt nicht" };

const clock = (t: number) => new Date(t * 1000).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
const duration = (min: number) => `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")}`;

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <section className="mt-8"><h2 className="mb-3 text-lg font-semibold">{title}</h2>{children}</section>;
}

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
  const [state, setState] = useState<"" | "Kopiert" | "Kopieren geht hier nicht">("");
  return (
    <button type="button" className={secondary} onClick={async () => { setState((await copy(text)) ? "Kopiert" : "Kopieren geht hier nicht"); setTimeout(() => setState(""), 2000); }}>
      <span aria-live="polite">{state || label}</span>
    </button>
  );
}

function NoBluetooth() {
  return (
    <Section title="Dieser Browser kann kein Bluetooth">
      <p className="text-soft">Auf dem iPhone geht es nur mit der App Bluefy. Öffne diese Seite dort.</p>
      <div className="mt-4 flex flex-wrap gap-3">
        <a className={`${primary} inline-flex items-center`} href={BLUEFY}>Bluefy laden</a>
        <CopyButton text={location.href} label="Adresse kopieren" />
      </div>
    </Section>
  );
}

function StepList({ steps }: { steps: Record<StepId, Step> }) {
  return (
    <ol className="divide-y divide-line rounded-xl bg-panel px-4" aria-live="polite">
      {STEPS.map(([id, name]) => {
        const s = steps[id];
        return (
          <li key={id} className="py-3">
            <div className="flex justify-between gap-4">
              <span>{name}</span>
              <span className={s.state === "ok" ? "font-semibold text-accent" : s.state === "bad" ? "font-semibold text-bad" : "text-soft"}>{STATE_TEXT[s.state]}</span>
            </div>
            {s.note && <p className="mt-1 text-sm text-soft">{s.note}</p>}
          </li>
        );
      })}
    </ol>
  );
}

const LANES: [StageKind, string][] = [["wach", "Wach"], ["rem", "REM"], ["leicht", "Leicht"], ["tief", "Tief"]];

function NightView({ night, hrv }: { night: Night; hrv: number | null }) {
  const span = night.end - night.start, m = night.minutes;
  const asleep = m.tief + m.leicht + (m.rem ?? 0);
  const values: [string, string][] = [
    ["Schlafwert", night.score === null ? "keine Angabe" : String(night.score)],
    ["Puls im Schlaf", night.heartRate === null ? "keine Angabe" : `${night.heartRate} bpm`],
    ["HRV", hrv === null ? "keine Angabe" : `${hrv} ms`],
  ];
  return (
    <Section title="Letzte Nacht">
      <div className="rounded-xl bg-panel p-4">
        <p className="text-3xl font-semibold tabular-nums">{duration(asleep)}</p>
        <p className="mt-1 text-soft tabular-nums">
          {new Date(night.end * 1000).toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long" })}, {clock(night.start)} bis {clock(night.end)}
        </p>
        <svg viewBox="0 0 100 40" preserveAspectRatio="none" className="mt-4 h-28 w-full" role="img" aria-label="Schlafphasen über die Nacht">
          {night.stages.map((s) => (
            <rect key={s.start} className={`stage-${s.kind}`} x={((s.start - night.start) / span) * 100} width={((s.end - s.start) / span) * 100}
              y={LANES.findIndex(([k]) => k === s.kind) * 10 + 1} height={8} />
          ))}
        </svg>
        <ul className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2 text-sm">
          {LANES.map(([kind, name]) => (
            <li key={kind} className="flex items-center gap-2">
              <span className={`stage-${kind} size-3 rounded-sm`} />{name}
              <span className="ml-auto tabular-nums text-soft">{m[kind] === null ? "keine Angabe" : duration(m[kind])}</span>
            </li>
          ))}
        </ul>
        <dl className="mt-4 divide-y divide-line border-t border-line">
          {values.map(([k, v]) => <div key={k} className="flex justify-between py-2.5"><dt>{k}</dt><dd className="tabular-nums text-soft">{v}</dd></div>)}
        </dl>
      </div>
    </Section>
  );
}

export function App() {
  const strap = useStrap();
  const [text, setText] = useState(loadKey);
  const [saved, setSaved] = useState(() => loadKey() !== "");
  const [visible, setVisible] = useState(false);
  const [keyError, setKeyError] = useState("");
  const supported = hasBluetooth();
  const off = strap.phase === "off";

  const connect = (all: boolean) => {
    const key = parseKey(text);
    if (!key) return setKeyError("Der Schlüssel besteht aus 32 Zeichen, nur 0 bis 9 und a bis f. Ein 0x davor stört nicht.");
    setKeyError("");
    paused.current = false;
    void strap.connect(key, all, () => setSaved(saveKey(key)));
  };

  // In der App braucht ein bekannter Strap keinen Fingertipp, beim Start und bei jeder Rückkehr.
  const { phase, connect: open } = strap;
  const paused = useRef(false);
  useEffect(() => {
    if (!IN_APP || phase !== "off") return;
    const resume = () => {
      const key = parseKey(loadKey());
      if (document.visibilityState === "visible" && !paused.current && key && knownStrap()) void open(key, false, () => {});
    };
    document.addEventListener("visibilitychange", resume);
    return () => document.removeEventListener("visibilitychange", resume);
  }, [phase, open]);
  useEffect(() => {
    const key = parseKey(loadKey());
    if (IN_APP && key && knownStrap()) void open(key, false, () => {});
  }, [open]);

  return (
    <main className="mx-auto max-w-lg px-5 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(3rem,env(safe-area-inset-bottom))]">
      <h1 className="text-2xl font-bold">Pulswerk</h1>
      <p className="mt-1 text-soft">{IN_APP ? "Testversion: Lässt sich dein Helio Strap auslesen?" : "Testseite: Lässt sich dein Helio Strap in diesem Browser auslesen?"}</p>

      {!supported && <NoBluetooth />}

      {supported && off && (
        <Section title="Verbinden">
          <form onSubmit={(e) => { e.preventDefault(); connect(false); }}>
            <label htmlFor="key" className="font-medium">Schlüssel des Straps</label>
            <div className="mt-2 flex gap-2">
              <input id="key" type={visible ? "text" : "password"} value={text} onChange={(e) => { setText(e.target.value); setKeyError(""); }}
                autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} aria-invalid={!!keyError} aria-describedby="key-help"
                className="min-h-12 w-full min-w-0 rounded-lg border border-field bg-panel px-3 font-mono text-base" />
              <button type="button" className={secondary} aria-pressed={visible} onClick={() => setVisible(!visible)}>{visible ? "Verbergen" : "Zeigen"}</button>
            </div>
            <p id="key-help" className={`mt-2 text-sm ${keyError ? "text-bad" : "text-soft"}`} role={keyError ? "alert" : undefined}>
              {keyError || <>{IN_APP ? "Er bleibt auf diesem iPhone." : "Er bleibt in diesem Browser."} <a className={link} href={KEY_GUIDE}>So liest du ihn aus</a></>}
            </p>
            {saved && <button type="button" className="mt-1 min-h-11 text-sm text-soft underline underline-offset-4" onClick={() => { forgetKey(); forgetStrap(); setText(""); setSaved(false); }}>Gespeicherten Schlüssel löschen</button>}
            <p className="mt-4 text-soft">Beende Zepp vorher ganz und trage den Strap oder halte ihn ans iPhone.</p>
            {strap.error && <p role="alert" className="mt-4 text-bad">{strap.error}</p>}
            <div className="mt-5 flex flex-wrap gap-3">
              <button type="submit" className={primary}>Verbinden</button>
              <button type="button" className={secondary} onClick={() => connect(true)}>Alle Geräte zeigen</button>
            </div>
          </form>
        </Section>
      )}

      {strap.phase === "on" && (
        <Section title="Puls jetzt">
          <p className="text-6xl font-semibold tabular-nums">{strap.bpm ?? "–"}<span className="ml-2 text-lg font-normal text-soft">bpm</span></p>
          {strap.bpm === null && strap.steps.pulse.state === "ok" && <p className="mt-2 text-sm text-soft">Warte auf den ersten Wert. Der Strap muss am Körper sitzen.</p>}
        </Section>
      )}

      {supported && (!off || strap.steps.radio.state !== "idle") && (
        <Section title="Prüfung">
          {strap.phase === "choosing" && <p className="mb-3 text-soft" role="status">Suche den Strap …</p>}
          <StepList steps={strap.steps} />
          {strap.phase === "on" && (
            <div className="mt-4 flex flex-wrap gap-3">
              <button type="button" className={secondary} disabled={strap.steps.night.state === "busy" || strap.steps.night.state === "idle"} onClick={() => void strap.loadNight()}>Nacht neu abrufen</button>
              <button type="button" className={secondary} onClick={() => { paused.current = true; strap.disconnect(); }}>Trennen</button>
            </div>
          )}
        </Section>
      )}

      {strap.night && <NightView {...strap.night} />}

      {strap.log.length > 0 && (
        <Section title="Protokoll">
          <p className="mb-3 text-sm text-soft">Enthält weder Schlüssel noch Seriennummer oder Messwerte. Klappt etwas nicht, hilft es bei der Fehlersuche.</p>
          <CopyButton text={strap.log.join("\n")} label="Protokoll kopieren" />
          <pre className="mt-3 max-h-72 overflow-auto rounded-xl bg-panel p-3 text-xs break-words whitespace-pre-wrap select-text">{strap.log.join("\n")}</pre>
        </Section>
      )}
    </main>
  );
}
