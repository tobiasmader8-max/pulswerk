import { Activity, BellRing, ChevronRight, Database, HeartPulse, House, LifeBuoy, MessageCircle, Moon, Target, UserRound, Watch, type LucideIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { compareBackup, exportAll, importBackup, readBackup, type Backup } from "../lib/db";
import { clock, dateShort, dayName, hours, num, span } from "../lib/format";
import { dayKey, type DayKey, type Profile, type Weights } from "../lib/model";
import { latestWeight } from "../lib/weight";
import { maxHr, type Day } from "../lib/metrics";
import { loadCoachKey } from "../lib/coach";
import { daysCsv, handOver } from "../lib/export";
import { hasProfile } from "../lib/profile";
import { SPORTS } from "../lib/sports";
import { forgetTrainer, useTrainer } from "../bike/trainer";
import { forgetKey, loadKey, parseKey, saveKey } from "../key";
import { BLUEFY, forgetStrap, hasBluetooth, IN_APP } from "../platform";
import { Confirm, primary, quiet, secondary, Section, Toggle } from "../ui/parts";
import { standText } from "../ui/status";
import { HOME_PARTS } from "./home";
import { ScreenToggle, TileEditor } from "./tiles";
import type { Step, StepId, useStrap } from "../use-strap";
import type { AppSettings } from "../lib/notices";
import { AppSection } from "./app-settings";
import { BridgeSection } from "./bridge";
import { CloudSection } from "./cloud";
import { loadCloud, type Applied } from "../lib/cloud";
import { ZoneSettings } from "./zones";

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

type Props = {
  weights: Weights; /** Unterseite, leer für die Übersicht. */ page: string; go: (to: string) => void; charge: number | null; stand: number | null;
  app: AppSettings; setApp: (a: AppSettings) => void; days: Map<DayKey, Day>; strap: ReturnType<typeof useStrap>; syncing: string | null; sync: () => void; profile: Profile; setProfile: (p: Profile) => void; demo: boolean; setDemo: (v: boolean) => void; applied: Applied; /** Meldung zum letzten Online-Abgleich, leer heißt gut. */ cloudFailed: string; reload: () => Promise<void>; onConnect: () => void; onDisconnect: () => void;
};
const wake = (m: number | null) => (m === null ? "Übliche Zeit" : `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")} Uhr`);

/** Einstellungen: oben der Strap, darunter Gruppen, jede Zeile zeigt gleich ihren jetzigen Stand. */
export function More(props: Props) {
  const { page } = props, sub = PAGES[page];
  if (!sub) return <Menu {...props} />;
  return <><h1 className="mt-4 text-3xl font-medium">{sub[0]}</h1>{sub[1](props)}</>;
}

function Row({ icon: Icon, name, value, onClick }: { icon: LucideIcon; name: string; value?: string; onClick: () => void }) {
  return <li><button type="button" className="flex min-h-14 w-full items-center gap-3 text-left active:opacity-80" onClick={onClick}><Icon className="size-5 shrink-0 text-soft" aria-hidden /><span className="min-w-0 flex-1 hyphens-auto">{name}</span>{value && <span className="max-w-[50%] text-right text-soft">{value}</span>}<ChevronRight className="size-5 shrink-0 text-soft" aria-hidden /></button></li>;
}
const Group = ({ title, children }: { title: string; children: ReactNode }) => <section className="mt-7"><h2 className="mb-2 px-1 text-sm text-soft caps">{title}</h2><ul className="divide-y divide-line rounded-2xl bg-panel px-4">{children}</ul></section>;

function Menu({ go, app, strap, syncing, sync, charge, stand, profile: p, demo, setDemo }: Props) {
  const on = strap.phase === "on", ready = on && !syncing && strap.steps.night.state !== "busy" && strap.steps.night.state !== "idle", old = app.backup === null || Date.now() / 1000 - app.backup > 30 * 86400;
  const about = [p.age && `${p.age} Jahre`, p.weight && `${num(p.weight)} kg`].filter(Boolean).join(", ");
  return (
    <>
      <h1 className="mt-4 text-3xl font-medium">Einstellungen</h1>
      <section className="mt-4 rounded-2xl bg-panel p-4" aria-label="Strap">
        <div className="flex items-center gap-4">
          <span className={`grid size-12 shrink-0 place-items-center rounded-full bg-raised ${on ? "text-gut" : "text-soft"}`}><Watch className="size-6" aria-hidden /></span>
          <div className="min-w-0 flex-1"><p className="text-base font-medium">Helio Strap</p><p className="text-soft" role="status">{on ? (syncing ? `Hole ${syncing} …` : strap.bpm ? `Verbunden, Puls ${strap.bpm}` : "Verbunden") : strap.phase === "off" ? "Nicht verbunden" : "Verbindet …"}</p></div>
          {charge !== null && <p className="text-right"><span className="figure block text-3xl leading-none">{charge}%</span><span className="text-sm text-soft">{on ? "Akku" : "Akku zuletzt"}</span></p>}
        </div>
        {charge !== null && <span className="mt-4 block h-2 overflow-hidden rounded-full bg-raised" aria-hidden><span className="block h-full rounded-full" style={{ width: `${charge}%`, background: charge <= 15 ? "var(--color-niedrig)" : charge <= 30 ? "var(--color-warm)" : "var(--color-gut)" }} /></span>}
        {stand !== null && <p className="mt-3 text-sm text-soft">{standText(stand)}</p>}
        <div className="mt-3 grid grid-cols-2 gap-2">{on ? <button type="button" className={`${secondary} px-2`} disabled={!ready} onClick={sync}>Jetzt abrufen</button> : <button type="button" className={`${primary} px-2`} onClick={() => go("mehr/strap")}>Verbinden</button>}<button type="button" className={`${secondary} px-2`} onClick={() => go("mehr/strap")}>Einzelheiten</button></div>
      </section>

      <Group title="Du">
        <Row icon={UserRound} name="Profil" value={about || "Nicht ausgefüllt"} onClick={() => go("mehr/profil")} />
        <Row icon={HeartPulse} name="Pulszonen" value={p.zones ? "Eigene" : "Berechnet"} onClick={() => go("mehr/zonen")} />
        <Row icon={Target} name="Wochenziele" value={`${num(p.plan.steps)} Schritte`} onClick={() => go("plan")} />
        <Row icon={Moon} name="Schlafplaner" value={wake(p.wake)} onClick={() => go("schlafplaner")} />
      </Group>
      <Group title="App">
        <Row icon={House} name="Übersicht anpassen" value={app.hidden.length ? `${HOME_PARTS.length - app.hidden.length} von ${HOME_PARTS.length}` : "Alles"} onClick={() => go("mehr/uebersicht")} />
        <Row icon={Activity} name="Aktivitäten" value={app.countdown ? "Mit Countdown" : "Ohne Countdown"} onClick={() => go("mehr/aktivitaeten")} />
        {IN_APP && <Row icon={BellRing} name="Mitteilungen und Abruf" value={app.notify ? "An" : "Aus"} onClick={() => go("mehr/mitteilungen")} />}
        <Row icon={MessageCircle} name="Coach" value={loadCoachKey() ? "An" : "Aus"} onClick={() => go("coach")} />
      </Group>
      <Group title="Daten und Hilfe">
        <Row icon={Database} name="Deine Daten" value={loadCloud() ? "Online" : app.backup === null ? "Nie gesichert" : `Gesichert ${dayName(dayKey(app.backup))}`} onClick={() => go("mehr/daten")} />
        <Row icon={LifeBuoy} name="Hilfe und Protokoll" onClick={() => go("mehr/hilfe")} />
        <li><Toggle label="Beispieldaten zeigen" on={demo} change={setDemo} /></li>
      </Group>
      {old && !demo && stand !== null && !loadCloud() && <p className="mt-3 text-sm text-soft">Deine Werte liegen nur {IN_APP ? "in dieser App" : "in diesem Browser"}. Schalte unter Deine Daten den Online-Abgleich ein oder sichere sie etwa einmal im Monat als Datei.</p>}
      <p className="mt-6 text-center text-sm text-soft">Pulswerk ist kein medizinisches Produkt und gehört nicht zu Zepp Health oder Amazfit.</p>
    </>
  );
}

function StrapPage({ strap, syncing, sync, onConnect, onDisconnect }: Props) {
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
            <details className="mt-3 rounded-2xl bg-panel p-4"><summary className="-m-4 cursor-pointer p-4 font-medium">So liest du den Schlüssel aus</summary>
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
    </>
  );
}

function HomePage({ app, setApp }: Props) {
  return (
    <>
      <p className="mt-2 text-soft">Was du abwählst, verschwindet nur von der Übersicht. Die Ringe bleiben immer.</p>
      <div className="mt-4 divide-y divide-line rounded-2xl bg-panel px-4">{HOME_PARTS.map(([id, name]) => <Toggle key={id} label={name} on={!app.hidden.includes(id)} change={(on) => setApp({ ...app, hidden: on ? app.hidden.filter((x) => x !== id) : [...app.hidden, id] })} />)}</div>
    </>
  );
}

function ActivityPage({ app, setApp }: Props) {
  const [sport, setSport] = useState("run"), bike = useTrainer();
  return (
    <>
      <div className="mt-4 rounded-2xl bg-panel px-4"><Toggle label="Countdown vor dem Start" note="Drei Sekunden, um das iPhone einzustecken" on={app.countdown} change={(countdown) => setApp({ ...app, countdown })} /></div>
      <div className="mt-3"><ScreenToggle on={app.screenOn} change={(screenOn) => setApp({ ...app, screenOn })} /></div>
      <Section title="Ansicht unterwegs">
        <label className="block"><span className="sr-only">Sportart</span><select className={`${input} mb-3`} value={sport} onChange={(e) => setSport(e.target.value)}>{SPORTS.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
        <TileEditor sport={sport} tiles={app.tiles} setTiles={(tiles) => setApp({ ...app, tiles })} />
      </Section>
      <Section title="Rad für drinnen">{bike.name ? <div className="rounded-2xl bg-panel p-4"><p className="font-medium">{bike.name}</p><p className="text-soft">Verbindet sich von selbst, wenn du Radfahren indoor öffnest.</p><Confirm className={`${quiet} text-sm`} label="Dieses Rad vergessen" question={`${bike.name} vergessen? Du kannst es jederzeit neu verbinden.`} yes="Vergessen" run={forgetTrainer} /></div> : <p className="text-soft">Noch keins verbunden. Das geht beim Start von Radfahren indoor.</p>}</Section>
    </>
  );
}

function HelpPage({ days, strap }: Props) {
  const log = [...strap.log, ...useTrainer().log].join("\n");
  return (
    <>
      <Section title="Werte vergleichen">
        <p className="mb-3 text-sm text-soft">Stimmt etwas nicht mit Zepp überein? Hier kopierst du die Werte der letzten zehn Tage als Text. Er enthält deine Messwerte, schick ihn nur, wem du willst.</p>
        <CopyButton text={compare(days)} label="Werte kopieren" />
      </Section>
      <Section title="Protokoll">
        {log ? <>
          <p className="mb-3 text-sm text-soft">Enthält weder Schlüssel noch Seriennummer oder Messwerte. Klappt etwas nicht, hilft es bei der Fehlersuche.</p>
          <CopyButton text={log} label="Protokoll kopieren" />
          <pre className="mt-3 max-h-72 overflow-auto rounded-xl bg-panel p-3 text-sm break-words whitespace-pre-wrap select-text">{log}</pre>
        </> : <p className="text-soft">Sobald sich der Strap oder dein Rad verbindet, steht hier, was dabei passiert.</p>}
      </Section>
    </>
  );
}

const PAGES: Record<string, [string, (p: Props) => ReactNode]> = {
  strap: ["Strap", (p) => <StrapPage {...p} />],
  profil: ["Profil", (p) => <ProfileForm profile={p.profile} setProfile={p.setProfile} weights={p.weights} go={p.go} />],
  zonen: ["Pulszonen", (p) => <ZoneSettings profile={p.profile} setProfile={p.setProfile} />],
  uebersicht: ["Übersicht anpassen", (p) => <HomePage {...p} />],
  aktivitaeten: ["Aktivitäten", (p) => <ActivityPage {...p} />],
  mitteilungen: ["Mitteilungen und Abruf", (p) => IN_APP && <AppSection app={p.app} setApp={p.setApp} />],
  daten: ["Deine Daten", (p) => <DataTools {...p} />],
  hilfe: ["Hilfe und Protokoll", (p) => <HelpPage {...p} />],
};

/** Die letzten zehn Tage in Textform, mit dem, was der Strap selbst gemeldet hat. */
function compare(days: Map<DayKey, Day>) {
  const v = (x: number | null | undefined, digits = 0) => (x == null ? "–" : num(x, digits));
  return ["Tag | Schlaf von–bis | geschlafen/Bedarf | wach | Schlafwert (Strap) | HRV | Ruhepuls | Ø Puls Nacht | Erholung (Strap) | Belastung | Atmung | Hauttemperatur | Sauerstoff | Pulsabfall",
    ...[...days.values()].slice(-10).map((d) => { const s = d.sleep; return `${d.key} | ${s ? `${clock(s.night.start)}–${clock(s.night.end)} | ${hours(s.asleep)}/${hours(d.need)} | ${hours(s.awake)} | ${v(d.sleepScore)} (${v(s.night.score)}) | ${v(s.hrv)} | ${v(s.rhr)} | ${v(s.night.heartRate)}` : "– | – | – | – | – | – | –"} | ${v(d.recovery?.score)} (${v(d.strapScore)}) | ${v(d.strain, 1)} | ${v(s?.breath, 1)} | ${v(s?.temperature, 1)} | ${v(s?.spo2, 1)} | ${v(d.dip)}`; })].join("\n");
}

const Field = ({ label, note, bad = false, children }: { label: string; note?: string; bad?: boolean; children: ReactNode }) => <label className="block"><span className="mb-1.5 block font-medium">{label}</span>{children}{note && <span role={bad ? "alert" : undefined} className={`mt-1 block text-sm ${bad ? "text-bad" : "text-soft"}`}>{note}</span>}</label>;
function NumberField({ label, note, value, min, max, onChange }: { label: string; note?: string; value: number | null; min: number; max: number; onChange: (v: number | null) => void }) {
  const [text, setText] = useState(value === null ? "" : String(value));
  const n = Number(text.replace(",", ".")), bad = text.trim() !== "" && !(n >= min && n <= max);
  return <Field label={label} bad={bad} note={bad ? `Nicht übernommen, erlaubt ist ${min} bis ${max}.` : note}><input inputMode="decimal" className={input} value={text} aria-invalid={bad} onChange={(e) => { const t = e.target.value, v = Number(t.replace(",", ".")); setText(t); if (!t.trim()) onChange(null); else if (v >= min && v <= max) onChange(v); }} /></Field>;
}
function ProfileForm({ profile: p, setProfile, weights, go }: { weights: Weights; go: (to: string) => void; profile: Profile; setProfile: (p: Profile) => void }) {
  return (
    <>
      <p className="mt-2 mb-5 text-soft">Damit werden Pulszonen, Belastung und Energie genauer. Alles ist freiwillig.</p>
      <div className="grid grid-cols-2 gap-4">
        <NumberField label="Alter" value={p.age} min={12} max={100} onChange={(age) => setProfile({ ...p, age })} />
        {latestWeight(weights) ? <div><span className="mb-1.5 block font-medium">Gewicht in kg</span><button type="button" className={`${input} text-left`} onClick={() => go("gewicht")}>{num(latestWeight(weights)!.kg, 1)}</button></div>
          : <NumberField label="Gewicht in kg" value={p.weight} min={30} max={250} onChange={(weight) => setProfile({ ...p, weight })} />}
        <Field label="Geschlecht"><select className={input} value={p.sex ?? ""} onChange={(e) => setProfile({ ...p, sex: (e.target.value || null) as Profile["sex"] })}><option value="">Keine Angabe</option><option value="w">Weiblich</option><option value="m">Männlich</option></select></Field>
        <Field label="Schlafbedarf"><select className={input} value={p.sleepFixed ? p.sleepGoal : "eigen"} onChange={(e) => setProfile(e.target.value === "eigen" ? { ...p, sleepFixed: false } : { ...p, sleepFixed: true, sleepGoal: Number(e.target.value) })}><option value="eigen">Aus meinen Nächten</option>{[420, 450, 480, 510, 540].map((m) => <option key={m} value={m}>{span(m)}</option>)}</select></Field>
        <div className="col-span-2"><NumberField label="Höchster Puls" value={p.maxHr} min={120} max={230} note={p.maxHr ? "Gemessener Wert" : `Leer lassen, wenn du ihn nicht kennst. Dann gilt ${maxHr({ ...p, maxHr: null })}.`} onChange={(v) => setProfile({ ...p, maxHr: v })} /></div>
        <div className="col-span-2"><NumberField label="VO₂max" value={p.vo2max ?? null} min={20} max={90} note="Leer lassen, dann nimmt Pulswerk den Wert vom Strap oder berechnet ihn aus deinen Läufen und Radfahrten. Ein Eintrag hier geht immer vor." onChange={(v) => setProfile({ ...p, vo2max: v })} /></div>
      </div>
    </>
  );
}

type Pending = { backup: Backup; fresh: Awaited<ReturnType<typeof compareBackup>>; profile: boolean };
const many = (n: number, one: string, more: string) => `${num(n)} ${n === 1 ? one : more}`;
function DataTools({ applied, cloudFailed, app, setApp, demo, weights, days, reload, profile, setProfile }: Props) {
  const [online, setOnline] = useState(() => !!loadCloud()), [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null), [pending, setPending] = useState<Pending | null>(null);
  const save = async () => {
    try { if (await handOver(new File([await exportAll(profile)], `pulswerk-${dayKey(Date.now() / 1000)}.json`, { type: "application/json" }))) { setApp({ ...app, backup: Date.now() / 1000 }); setNote({ text: "Sicherung erstellt." }); } }
    catch { setNote({ text: "Die Sicherung ließ sich nicht erstellen.", bad: true }); }
  };
  const table = () => handOver(new File([daysCsv(days, weights)], `pulswerk-tage-${dayKey(Date.now() / 1000)}.csv`, { type: "text/csv" })).catch(() => setNote({ text: "Die Tabelle ließ sich nicht erstellen.", bad: true }));
  const list = [...days.values()], first = list.find((d) => d.sleep || d.workouts.length || d.seen);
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
    <>
      <dl className="mt-4 grid grid-cols-3 gap-3 rounded-2xl bg-panel p-4">{([["Nächte", num(list.filter((d) => d.sleep).length)], ["Aktivitäten", num(list.reduce((n, d) => n + d.workouts.length, 0))], ["Seit", first ? dateShort(first.key) : "–"]] as const).map(([k, v]) => <div key={k}><dt className="text-sm text-soft caps">{k}</dt><dd className="figure mt-0.5 text-xl">{v}</dd></div>)}</dl>
      <CloudSection turned={setOnline} applied={applied} demo={demo} failed={cloudFailed} />
      <Section title="Sicherung als Datei">
      <p className="text-soft">{online ? "Eine zusätzliche Kopie zum Aufheben, unabhängig vom Online-Abgleich." : <>Deine Werte liegen nur {IN_APP ? "in dieser App" : "in diesem Browser"}. {IN_APP ? "Löschst du die App" : "Löschst du die Browserdaten"}, sind sie weg. Sichere sie darum online oder ab und zu als Datei.</>}</p>
      <div className="mt-4 flex flex-wrap gap-3">
        <button type="button" className={secondary} onClick={() => void save()}>Sicherung speichern</button>
        <label className={`${secondary} cursor-pointer focus-within:outline-2`}>Sicherung laden<input type="file" accept="application/json,.json" className="sr-only" onChange={(e) => { void load(e.target.files?.[0]); e.target.value = ""; }} /></label>
      </div>
      <p className="mt-3 text-sm text-soft">In der Sicherung stecken alle Messwerte, Aktivitäten, das Tagebuch, dein Gewicht, dein Profil, Zonen und Ziele. Der Schlüssel des Straps und der des Coachs fehlen absichtlich, heb sie getrennt auf. Auch das Profilbild ist nicht dabei.</p>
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
      <Section title="Tabelle"><p className="mb-3 text-soft">Alle Tageswerte als CSV-Datei für Excel oder Numbers. Sie enthält deine Messwerte im Klartext.</p><button type="button" className={secondary} onClick={() => void table()}>Tabelle erstellen</button></Section>
      <BridgeSection days={days} weights={weights} demo={demo} />
      <Section title="Was dein Gerät verlässt"><p className="text-soft">Diese Dinge gehen nach außen: Fragen an den Coach schicken Tageswerte an den Anbieter, den du beim Einschalten wählst, also Groq oder APInex. Karten und Satellitenbilder kommen von Esri. Esri sieht dabei, welchen Ausschnitt du ansiehst, auch während einer Aktivität mit GPS. Verbindest du Tagwaage, liegen deine Aktivitäten der letzten 30 Tage und dein Gewicht verschlüsselt in einem Zwischenspeicher bei Netlify. Lesen können sie nur deine beiden Apps. Mit dem Online-Abgleich liegen dort alle Messwerte, Aktivitäten samt Strecken, Tagebuch, Gewicht, Profil und Profilbild, ebenfalls verschlüsselt. Der Schlüssel des Straps und der des Coachs bleiben auf dem Gerät.</p></Section>
    </>
  );
}
