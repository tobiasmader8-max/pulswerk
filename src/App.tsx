import { Activity, BatteryCharging, Flame, House, Moon, Settings, type LucideIcon } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { loadKey, parseKey } from "./key";
import { deleteWorkout, loadData, saveWorkout } from "./lib/db";
import { demoData } from "./lib/demo";
import { timer } from "./lib/format";
import { buildDays, type Day } from "./lib/metrics";
import { dayKey, emptyData, type Data, type DayKey } from "./lib/model";
import { loadProfile, saveProfile } from "./lib/profile";
import { activeSeconds, clearDraft, loadDraft, recorder, toWorkout, useRecording, type Draft, type Recording } from "./lib/recorder";
import { sportOf } from "./lib/sports";
import { syncAll } from "./lib/sync";
import { hasBluetooth, IN_APP, knownStrap } from "./platform";
import type { History } from "./strap/history";
import { DayNav, primary, secondary } from "./ui/parts";
import { useStrap } from "./use-strap";
import { Activities, Detail, Start } from "./views/activities";
import { More } from "./views/more";
import { Record, useClock } from "./views/record";
import { RecoveryView } from "./views/recovery";
import { SleepView } from "./views/sleep";
import { StrainView } from "./views/strain";
import { Today } from "./views/today";

const TABS: [string, string, LucideIcon][] = [["", "Übersicht", House], ["schlaf", "Schlaf", Moon], ["erholung", "Erholung", BatteryCharging], ["belastung", "Belastung", Flame], ["aktivitaeten", "Aktivitäten", Activity]];
const DEMO = "pulswerk.beispiel";
const route = () => location.hash.replace(/^#\/?/, "");
const go = (to: string) => { location.hash = `/${to}`; };

export function App() {
  const [path, setPath] = useState(route), [data, setData] = useState<Data | null>(null), [dbError, setDbError] = useState(false);
  const [profile, setProfile] = useState(loadProfile), [demo, setDemoState] = useState(() => { try { return localStorage.getItem(DEMO) === "1"; } catch { return false; } });
  const [syncing, setSyncing] = useState<string | null>(null), [failed, setFailed] = useState<string[]>([]), [draft, setDraft] = useState<Draft | null>(null), [saveError, setSaveError] = useState(false);
  const [today, setToday] = useState(() => dayKey(Date.now() / 1000)), [day, setDay] = useState<DayKey>(today);
  const rec = useRecording(), busy = useRef(false), stored = useRef<Data>(emptyData());

  const reload = useCallback(async () => {
    try { stored.current = await loadData(); setData(stored.current); setDbError(false); } catch { setData((d) => d ?? emptyData()); setDbError(true); }
  }, []);
  useEffect(() => { void reload(); void loadDraft().then((d) => d && !recorder.get() && setDraft(d)).catch(() => {}); }, [reload]);
  useEffect(() => { const f = () => { setPath(route()); scrollTo(0, 0); }; addEventListener("hashchange", f); return () => removeEventListener("hashchange", f); }, []);

  const sync = useCallback(async (history: History, log: (l: string) => void) => {
    if (busy.current) return;
    busy.current = true;
    try { setFailed(await syncAll(history, stored.current, log, setSyncing)); } finally { busy.current = false; setSyncing(null); await reload(); }
  }, [reload]);
  const strap = useStrap(sync, (v) => recorder.pulse(v));

  // Rückkehr zur Seite: neuer Tag, und der Strap verbindet sich ohne Fingertipp neu, wo das geht.
  const { phase, connect: open, resume, history, write } = strap, paused = useRef(false);
  useEffect(() => {
    const back = () => {
      if (document.visibilityState !== "visible") return;
      const now = dayKey(Date.now() / 1000);
      setDay((d) => (d === today ? now : d));
      setToday(now);
      if (phase === "on") { const h = history(); if (h) void sync(h, write).catch(() => {}); }
      if (phase !== "off" || paused.current || resume()) return;
      const key = parseKey(loadKey());
      if (IN_APP && key && knownStrap()) void open(key, false, () => {});
    };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [phase, open, resume, history, write, sync, today]);
  useEffect(() => { const key = parseKey(loadKey()); if (IN_APP && key && knownStrap()) void open(key, false, () => {}); }, [open]);

  const shown = useMemo<Data | null>(() => {
    if (!demo || !data) return data;
    const d = demoData();
    return { ...d, workouts: [...data.workouts, ...d.workouts].sort((a, b) => b.start - a.start) };
  }, [demo, data]);
  // `today` gehört dazu: Um Mitternacht beginnt ein neuer Tag.
  const days = useMemo(() => (shown && today ? buildDays(shown, profile) : new Map<DayKey, Day>()), [shown, profile, today]);
  const empty = !!shown && !shown.nights.length && !shown.workouts.length && !shown.minutes.chunks.size;
  const setDemo = (v: boolean) => { setDemoState(v); setDay(today); try { localStorage.setItem(DEMO, v ? "1" : "0"); } catch { /* gilt nur jetzt */ } };

  const keep = async (w: Parameters<typeof saveWorkout>[0]) => {
    try { await saveWorkout(w); await clearDraft(); setSaveError(false); await reload(); setDay(dayKey(w.start)); location.replace(`#/training/${w.id}`); }
    catch { setSaveError(true); setDraft({ ...w, pausedSince: w.end, saved: w.end }); location.replace("#/aktivitaeten"); }
  };

  const [name, id] = path.split("/"), current = days.get(day) ?? days.get(today);
  const tab = name === "training" || name === "start" ? "aktivitaeten" : name;
  if (rec && name === "aufnahme") {
    return (
      <main className="mx-auto max-w-lg px-5 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <Record rec={rec} bpm={strap.bpm} connected={phase === "on"} profile={profile} connect={() => go("mehr")} finish={() => { const w = recorder.finish(); if (w) void keep(w); }} discard={() => { void recorder.discard(); location.replace("#/aktivitaeten"); }} />
      </main>
    );
  }
  const item = name === "training" ? [...days.values()].flatMap((d) => d.workouts).find((w) => w.workout.id === id) : undefined;
  const dayView = ["", "schlaf", "erholung", "belastung"].includes(name);
  return (
    <>
      <header className="mx-auto flex max-w-lg items-center justify-between px-5 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <button type="button" className="flex min-h-11 items-center gap-2 text-sm text-soft" onClick={() => go("mehr")}>
          <span className={`size-2 rounded-full ${phase === "on" ? "bg-gut" : "bg-field"}`} />
          <span role="status">{phase === "on" ? (syncing ? `Hole ${syncing}` : strap.bpm ? `${strap.bpm} bpm` : "Verbunden") : phase === "off" ? "Strap nicht verbunden" : "Verbinde …"}</span>
        </button>
        <button type="button" className="-mr-2 grid size-11 place-items-center text-soft" aria-label="Strap und Einstellungen" onClick={() => go("mehr")}><Settings className="size-5" /></button>
      </header>
      <main className="mx-auto max-w-lg px-5 pb-[calc(9rem+env(safe-area-inset-bottom))]">
        {demo && name !== "mehr" && <p className="mt-1 flex items-center justify-between gap-3 rounded-lg bg-mittel px-3 text-sm font-semibold text-ground">Beispieldaten, nicht deine Werte<button type="button" className="min-h-11 underline underline-offset-4" onClick={() => setDemo(false)}>Beenden</button></p>}
        {dbError && <p role="alert" className="mt-2 text-bad">Dieser Browser speichert nichts. Im privaten Modus gehen Werte beim Schließen verloren.</p>}
        {saveError && <p role="alert" className="mt-2 text-bad">Die Aktivität ließ sich nicht speichern. Sie liegt noch als Entwurf vor, versuche es gleich noch einmal.</p>}
        {failed.length > 0 && !syncing && dayView && <p className="mt-2 text-sm text-soft">Nicht abrufbar: {failed.join(", ")}. Beim nächsten Abruf versucht Pulswerk es wieder.</p>}
        {draft && !rec && (
          <div className="mt-3 rounded-xl bg-panel p-4"><p className="font-semibold">Unterbrochene Aktivität: {sportOf(draft.sport).name}, {timer(activeSeconds({ ...draft, pausedSince: draft.pausedSince ?? draft.saved }, draft.saved))}</p>
            <div className="mt-3 flex flex-wrap gap-2"><button type="button" className={primary} onClick={() => { recorder.continue(draft); setDraft(null); go("aufnahme"); }}>Fortsetzen</button><button type="button" className={secondary} onClick={() => { setDraft(null); void keep(toWorkout(draft, draft.pausedSince ?? draft.saved)); }}>Speichern</button><button type="button" className={secondary} onClick={() => { setDraft(null); void clearDraft(); }}>Verwerfen</button></div>
          </div>
        )}
        {dayView && empty && <Welcome demo={() => setDemo(true)} />}
        {dayView && !empty && current && (
          <>
            <DayNav day={current.key} first={days.keys().next().value!} onChange={setDay} />
            {name === "" && <Today day={current} days={days} today={current.key === today} go={go} />}
            {name === "schlaf" && <SleepView day={current} days={days} data={shown!} profile={profile} />}
            {name === "erholung" && <RecoveryView day={current} days={days} />}
            {name === "belastung" && <StrainView day={current} days={days} data={shown!} profile={profile} go={go} />}
          </>
        )}
        {name === "aktivitaeten" && <Activities days={days} go={go} recording={!!rec} />}
        {name === "start" && <Start go={go} begin={(sport) => { setDraft(null); recorder.start(sport); location.replace("#/aufnahme"); }} />}
        {name === "training" && shown && (item ? <Detail key={id} item={item} profile={profile} back={() => go("aktivitaeten")} remove={id.startsWith("demo-") ? undefined : () => void deleteWorkout(id).then(reload).then(() => go("aktivitaeten"))} /> : <p className="mt-6 text-soft">Diese Aktivität gibt es nicht mehr.</p>)}
        {name === "mehr" && <More strap={strap} syncing={syncing} sync={() => { const h = history(); if (h) void sync(h, write).catch(() => {}); }} profile={profile} setProfile={(p) => { setProfile(p); saveProfile(p); }} demo={demo} setDemo={setDemo} reload={reload} back={() => go(rec ? "aufnahme" : "")} onConnect={() => { paused.current = false; }} onDisconnect={() => { paused.current = true; }} />}
      </main>
      <div className="fixed inset-x-0 bottom-0 border-t border-line bg-ground pb-[env(safe-area-inset-bottom)]">
        {rec && <RecordingBar rec={rec} />}
        <nav className="mx-auto grid max-w-lg grid-cols-5" aria-label="Bereiche">
          {TABS.map(([to, label, Icon]) => <a key={to} href={`#/${to}`} aria-current={tab === to ? "page" : undefined} className={`flex min-h-15 flex-col items-center justify-center gap-1 text-xs ${tab === to ? "font-semibold text-ink" : "text-soft"}`}><Icon className="size-5" aria-hidden />{label}</a>)}
        </nav>
      </div>
    </>
  );
}

function RecordingBar({ rec }: { rec: Recording }) {
  const now = useClock();
  return <button type="button" className="mx-auto flex min-h-12 w-full max-w-lg items-center justify-between bg-raised px-5" onClick={() => go("aufnahme")}><span className="font-medium">{sportOf(rec.draft.sport).name}{rec.draft.pausedSince !== null && ", Pause"}</span><span className="figure text-lg">{timer(activeSeconds(rec.draft, now))}</span></button>;
}

function Welcome({ demo }: { demo: () => void }) {
  return (
    <div className="mt-10">
      <h1 className="text-3xl font-semibold">Schlaf, Erholung und Belastung aus deinem Helio Strap</h1>
      <p className="mt-3 text-lg text-soft">{hasBluetooth() ? "Verbinde den Strap, dann holt Pulswerk deine Werte per Bluetooth. Nach sieben Nächten kennt es dein Übliches und zeigt die Erholung." : "Dieser Browser kann kein Bluetooth. Du kannst dir alles mit Beispieldaten ansehen und Aktivitäten mit GPS aufzeichnen."}</p>
      <div className="mt-6 grid gap-3"><button type="button" className={primary} onClick={() => go("mehr")}>Strap verbinden</button><button type="button" className={secondary} onClick={demo}>Mit Beispieldaten ansehen</button><button type="button" className={secondary} onClick={() => go("start")}>Aktivität aufzeichnen</button></div>
    </div>
  );
}
