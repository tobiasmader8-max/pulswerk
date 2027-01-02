import { Activity, Ellipsis, Hourglass, House, Pencil, RefreshCw, Sparkles, Square, type LucideIcon } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { loadKey, parseKey } from "./key";
import { itemsOf, NO_FILTER, recentSports } from "./lib/activities";
import { forgetChats, loadCoachKey, type Card } from "./lib/coach";
import { deleteWorkout, getMeta, loadData, saveJournal, saveWeight, saveWorkout, setMeta } from "./lib/db";
import { demoData } from "./lib/demo";
import { clock, dateShort, dayName, timer } from "./lib/format";
import { keepStorage, remindersOf } from "./lib/care";
import { Boundary } from "./ui/boundary";
import { withoutRunning } from "./lib/twins";
import { buildDays, keepPast, restingOf, zoneBounds, type Day } from "./lib/metrics";
import { dayKey, DEFAULT_PROFILE, emptyData, type Data, type DayKey, type Journal } from "./lib/model";
import { calm, go, goBack, replace, SHEET, useRoute, withoutMotion } from "./lib/nav";
import { exclusive, loadCloud, syncCloud, type Applied } from "./lib/cloud";
import { movesNow } from "./lib/zone";
import { loadProfile, saveProfile } from "./lib/profile";
import { cloudText } from "./views/cloud";
import { activeSeconds, clearDraft, loadDraft, recorder, toWorkout, useRecording, type Draft, type Recording } from "./lib/recorder";
import { switchReadings } from "./lib/readings";
import { endSearch } from "./lib/search";
import { nameOf, sportOf, SPORTS } from "./lib/sports";
import { latestWeight } from "./lib/weight";
import { addFit, FitError, matchFit, readFit, workoutFromFit, type FitRide } from "./lib/fit";
import { followRecording } from "./lib/live";
import { send } from "./lib/bridge";
import { NIGHT_WAIT, nightDue, syncAll } from "./lib/sync";
import { feel } from "./lib/haptics";
import { loadApp, loadSeen, notices, saveApp, saveSeen } from "./lib/notices";
import { BLUEFY, hasBluetooth, IN_APP } from "./platform";
import type { History } from "./strap/history";
import { Calendar } from "./ui/calendar";
import { Drawer } from "./ui/drawer";
import { STATUS, statusOn, withStatus } from "./lib/status";
import { StatusIcon, StatusSheet } from "./views/status";
import { useGestures } from "./ui/gestures";
import { button, Confirm, DayNav, primary, secondary, SportIcon } from "./ui/parts";
import { loadCharge, loadStand, saveCharge, saveStand, StrapStatus } from "./ui/status";
import { useStrap } from "./use-strap";
import { Activities, AddPast, Back, Detail, Start } from "./views/activities";
import { Leave } from "./ui/leave";
import { useNativeBar } from "./ui/native-bar";
import { NoticeOffer } from "./views/app-settings";
import { AgeView } from "./views/age";
import { AgeTrend } from "./views/agetrend";
import { FIRST, napOf } from "./lib/behaviors";
import { fetchMeals, journalOf, loadMeals, loosen, tagsOf, type Meals } from "./lib/meals";
import { CoachView, KnowledgeView } from "./views/coach";
import { OutlookView } from "./views/outlook";
import { COMPOSER, CoachSheet } from "./views/chat";
import { Health, PlanView, StressView } from "./views/health";
import { groupOf, MARKS, MarkView, type MarkId } from "./views/marks";
import { Home } from "./views/home";
import { Avatar, ProfileView } from "./views/profile";
import { PlannerView } from "./views/planner";
import { More } from "./views/more";
import { WorkoutReading } from "./views/readings";
import { Board } from "./views/board";
import { InfluenceView } from "./views/habits";
import { JournalView, type JournalChange } from "./views/journal";
import { Ready } from "./views/ready";
import { Record, useClock } from "./views/record";
import { RecoveryView } from "./views/recovery";
import { SleepView } from "./views/sleep";
import { StepsView } from "./views/steps";
import { StrainView } from "./views/strain";
import { WeightView } from "./views/weight";

/** Zuletzt das Zeichen für die Leiste, die iOS in der App selbst zeichnet. */
const TABS: [string, string, LucideIcon, string][] = [["", "Übersicht", House, "house.fill"], ["aktivitaeten", "Aktivitäten", Activity, "figure.run"], ["alter", "Körperalter", Hourglass, "hourglass"]];
/** Unterseiten. Links oben steht nur der Weg zurück. */
const DETAILS = ["schlaf", "erholung", "belastung", "gesundheit", "stress", "profil", "gewicht", "einfluss", "plan", "schlafplaner", "ausblick", "coach", "nachtragen", "mehr"];
const DAY_VIEWS = ["", "schlaf", "erholung", "belastung", "gesundheit", "stress", "wert", "alter"];
const VIEWS = [...DAY_VIEWS, "profil", "gewicht", "tagebuch", "einfluss", "plan", "schlafplaner", "ausblick", "coach", "nachtragen", "aktivitaeten", "training", "mehr"];
/** Zu welchem Bereich der unteren Leiste eine Ansicht gehört. */
const HOME_OF: Record<string, string> = { schlaf: "", erholung: "", belastung: "", stress: "", tagebuch: "", plan: "", schlafplaner: "", ausblick: "", coach: "", einfluss: "", bereit: "", wert: "", gesundheit: "", profil: "", gewicht: "alter", nachtragen: "aktivitaeten", training: "aktivitaeten" };
const DEMO = "pulswerk.beispiel";
/** So lange fragt die Rückkehr zur Seite nicht noch einmal im Netz nach. */
const CLOUD_EVERY = 5 * 60_000;
const HINT = "pulswerk.gesten";
/** Eine geteilte Datei, die noch auf ihre Aktivität wartet. */
const WAITING = "fit.wartet";
const ROOTS = TABS.map(([to]) => to);

export function App() {
  const place = useRoute(ROOTS), path = place.under, [data, setData] = useState<Data | null>(null), [dbError, setDbError] = useState<string | null>(null);
  const [profile, setProfile] = useState(loadProfile), [demo, setDemoState] = useState(() => { try { const on = localStorage.getItem(DEMO) === "1"; if (on) switchReadings(true); return on; } catch { return false; } });
  const [syncing, setSyncing] = useState<string | null>(null), [failed, setFailed] = useState<string[]>([]), [draft, setDraft] = useState<Draft | null>(null), [saveError, setSaveError] = useState(false);
  const [today, setToday] = useState(() => dayKey(Date.now() / 1000)), [day, setDay] = useState<DayKey>(today);
  const [filter, setFilter] = useState(NO_FILTER), [ride, setRideState] = useState<FitRide | null>(null), [fitNote, setFitNote] = useState(""), [quiet, setQuiet] = useState(true);
  const setRide = useCallback((r: FitRide | null) => { setRideState(r); void setMeta(WAITING, r ?? undefined).catch(() => {}); }, []);
  useEffect(() => { void getMeta<FitRide>(WAITING).then((r) => { if (r) setRideState((now) => now ?? r); }).catch(() => {}); }, []);
  const [app, setAppState] = useState(loadApp), changeApp = (a: typeof app) => { saveApp(a); setAppState(a); };
  const [stand, setStand] = useState(loadStand), [note, setNote] = useState(""), [asking, setAsking] = useState<string | null>(null), [card, setCard] = useState<Card | null>(null), [picking, setPicking] = useState<string | null>(null), [checking, setChecking] = useState<string | null>(null), [managing, setManaging] = useState<string | null>(null), [choosing, setChoosing] = useState(false), [notes, setNotes] = useState<Record<DayKey, string[] | null>>({});
  const [hint, setHint] = useState(() => { try { return matchMedia("(pointer: coarse)").matches && !localStorage.getItem(HINT); } catch { return false; } });
  const learned = () => { setHint(false); try { localStorage.setItem(HINT, "1"); } catch { /* erscheint dann noch einmal */ } };
  useEffect(() => { if (!note) return; const t = setTimeout(() => setNote(""), 6000); return () => clearTimeout(t); }, [note]);
  const [meals, setMeals] = useState<Meals | null>(() => loadMeals()?.meals ?? null);
  const page = useRef<HTMLElement>(null), sign = useRef<HTMLDivElement>(null);
  const rec = useRecording(), busy = useRef(false), stored = useRef<Data>(emptyData()), edits = useRef(0);

  const reload = useCallback(async () => {
    try {
      const before = edits.current, fresh = await loadData();
      // Wurde beim Laden im Tagebuch getippt, ist der Stand hier der neuere.
      stored.current = before === edits.current ? fresh : { ...fresh, journal: stored.current.journal };
      setData(stored.current); setDbError(null);
    } catch (e) { setData((d) => d ?? emptyData()); setDbError(String(e)); }
  }, []);
  useEffect(() => { void reload(); void loadDraft().then(async (d) => {
    if (!d || recorder.get()) return;
    // iOS kann die Oberfläche beenden und neu laden, während das GPS weiterläuft.
    if (IN_APP && d.pausedSince === null && (await import("./native").then((n) => n.gpsRunning()))) recorder.adopt(d); else setDraft(d);
  }).catch(() => {}); }, [reload]);

  const charge = useRef<number | null>(null), known = useRef(profile);
  /** Plant Mitteilungen neu und meldet, was der letzte Abruf gebracht hat. */
  const announce = useCallback(async () => {
    const settings = loadApp();
    if (!IN_APP) return;
    const n = await import("./native");
    if (!settings.notify) return n.deliver([]);
    const { expires } = await n.appInfo();
    const { list, seen } = notices({ days: buildDays({ ...stored.current, workouts: withoutRunning(stored.current.workouts, recorder.get()?.draft.start ?? null, Date.now() / 1000) }, known.current), profile: known.current, now: Date.now() / 1000, stand: loadStand(), expires, battery: charge.current, nap: napOf(stored.current.journal[dayKey(Date.now() / 1000)]), hidden: document.visibilityState === "hidden", kinds: settings.kinds, seen: loadSeen() });
    saveSeen(seen);
    await n.deliver(list);
  }, []);

  const sync = useCallback(async (history: History, log: (l: string) => void) => {
    if (busy.current) return;
    busy.current = true;
    // Auf Reisen gilt die neue Zone erst ab jetzt, alle Tage davor behalten ihre.
    const trips = movesNow(known.current.trips, Date.now() / 1000, loadStand());
    if (trips !== known.current.trips) { const p = { ...known.current, trips }; known.current = p; setProfile(p); saveProfile(p); setToday(dayKey(Date.now() / 1000)); }
    try { setFailed(await exclusive(() => syncAll(history, stored.current, log, setSyncing, reload))); const t = Date.now() / 1000; setStand(t); saveStand(t); } finally { busy.current = false; setSyncing(null); await reload(); await announce().catch((e) => log(`Mitteilungen nicht geplant: ${String(e)}`)); }
  }, [reload, announce]);
  const strap = useStrap(sync, (v) => recorder.pulse(v), () => recorder.get() !== null);

  const level = strap.steps.battery.note ? parseInt(strap.steps.battery.note) : null;
  useEffect(() => { charge.current = level ?? charge.current; known.current = profile; });
  useEffect(() => { if (level !== null) saveCharge(level); }, [level]);
  useEffect(() => { if (data) void announce().catch(() => {}); }, [data, app, profile, announce]);

  // Rückkehr zur Seite: neuer Tag, und der Strap verbindet sich ohne Fingertipp neu, wo das geht.
  const { phase, connect: open, auto, resume, rest, disconnect, history, write } = strap, paused = useRef(false);
  useEffect(() => {
    const back = () => {
      if (IN_APP && !recorder.get()) {
        const hidden = document.visibilityState === "hidden";
        rest(hidden);
        if (hidden && !loadApp().refresh) disconnect();
      }
      if (document.visibilityState !== "visible") return;
      const now = dayKey(Date.now() / 1000);
      setDay((d) => (d === today ? now : d));
      setToday(now);
      if (phase === "on") { const h = history(); if (h) void sync(h, write).catch(() => {}); }
      if (phase !== "off" || paused.current || resume()) return;
      const key = parseKey(loadKey());
      if (key) void auto(key);
    };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [phase, auto, resume, rest, disconnect, history, write, sync, today]);
  const wake = { on: app.screenOn, change: (screenOn: boolean) => changeApp({ ...app, screenOn }) };
  useEffect(() => recorder.keepScreen(app.screenOn), [app.screenOn]);
  // Sperrbildschirm und Dynamic Island, nur in der App.
  const bounds = useRef<number[]>([]);
  useEffect(() => { bounds.current = zoneBounds(profile); }, [profile]);
  useEffect(() => {
    if (!IN_APP) return;
    const native = import("./native");
    return followRecording(() => bounds.current, (l) => native.then((n) => n.showLive(l)), () => native.then((n) => n.endLive()));
  }, []);
  // iOS weckt die App zum Abruf.
  const woken = useRef<() => Promise<void>>(async () => {});
  useEffect(() => {
    woken.current = async () => {
      write("Abruf im Hintergrund");
      const h = phase === "on" ? history() : null, key = parseKey(loadKey());
      if (h) await sync(h, write); else if (phase === "off" && key && !paused.current) await auto(key);
    };
  }, [phase, auto, history, write, sync]);
  useEffect(() => {
    if (!IN_APP) return;
    const ends: (() => void)[] = [];
    let gone = false;
    const keep = (end: () => void) => { if (gone) end(); else ends.push(end); };
    void import("./native").then((n) => Promise.all([n.onRefresh(() => woken.current()).then(keep), n.onNoticeTap((to) => { setDay(dayKey(Date.now() / 1000)); go(to); }).then(keep), n.onSharedFile((file) => { setQuiet(!!recorder.get()); try { setRide(readFit(file)); setFitNote(""); } catch (e) { setRide(null); setFitNote(e instanceof FitError ? e.message : "Diese Datei ließ sich nicht lesen."); } }).then(keep)])).catch(() => {});
    return () => { gone = true; ends.forEach((end) => end()); };
  }, [setRide]);
  // Beim Öffnen und Neuladen. Der Schlüssel liegt erst nach der ersten Anmeldung vor.
  useEffect(() => { const key = parseKey(loadKey()); if (key && hasBluetooth()) void auto(key); }, [auto]);
  const tapToConnect = () => { const key = parseKey(loadKey()); paused.current = false; if (key) void open(key, false, () => {}); else go("mehr/strap"); };

  const invented = useMemo(() => (demo ? demoData() : null), [demo]), stock = data?.workouts, from = rec?.draft.start ?? draft?.start ?? null, until = rec ? null : draft && (draft.pausedSince ?? draft.saved);
  const real = useMemo(() => stock && withoutRunning(stock, from, until ?? Date.now() / 1000), [stock, from, until]);
  const workouts = useMemo(() => (invented ? [...(real ?? []), ...invented.workouts].sort((a, b) => b.start - a.start) : real ?? []), [invented, real]);
  const source = invented ?? data, minutes = source?.minutes, nights = source?.nights, samples = source?.samples;
  // Ohne Tagebuch, damit ein Tipp darin nicht alle Tage neu rechnet. Nur Schlaf am Tag geht in die Rechnung ein.
  const napText = JSON.stringify(Object.entries({ ...(invented ?? data)?.journal, ...(invented ? notes : {}) }).filter(([, tags]) => napOf(tags ?? undefined)));
  const loadedOnce = !!data, measured = useMemo(() => (loadedOnce && minutes && nights && samples ? { minutes, nights, samples, workouts, journal: Object.fromEntries(JSON.parse(napText)) as Journal, weights: {} } : null), [loadedOnce, minutes, nights, samples, workouts, napText]);
  // `today` gehört dazu: Um Mitternacht beginnt ein neuer Tag.
  // Nur was in die Auswertung eingeht: Neue Wochenziele oder Tagebuchfragen rechnen nichts neu.
  const { age, weight, sex, maxHr, zones, sleepGoal, sleepFixed, past, trips, status: states } = profile;
  const body = useMemo(() => ({ ...DEFAULT_PROFILE, age, weight, sex, maxHr, zones, sleepGoal, sleepFixed, past, trips, status: states }), [age, weight, sex, maxHr, zones, sleepGoal, sleepFixed, past, trips, states]);
  const days = useMemo(() => (measured && today ? buildDays(measured, body) : new Map<DayKey, Day>()), [measured, body, today]);
  const tracked = profile.habits, eaten = useMemo(() => (demo || !meals ? undefined : tagsOf(meals, days, tracked ?? FIRST)), [demo, meals, days, tracked]);
  const shown = useMemo<Data | null>(() => {
    if (!measured) return null;
    const own = Object.entries({ ...invented?.journal, ...notes }).filter((e): e is [string, string[]] => !!e[1]);
    return { ...measured, journal: invented ? (Object.fromEntries(own) as Journal) : data?.journal ?? {}, meals: eaten, weights: (invented ?? data)?.weights ?? {} };
  }, [measured, invented, notes, data, eaten]);
  // Beim Öffnen, bei jeder Rückkehr und im Tagebuch. Ohne Kopplung passiert nichts, ohne Netz gilt die letzte Fassung.
  const diaryOpen = path.startsWith("tagebuch");
  useEffect(() => {
    if (demo) return;
    const get = () => { if (document.visibilityState === "visible") void fetchMeals().then(setMeals).catch((e) => write(`Essen aus Tagwaage nicht geladen: ${String(e)}`)); };
    get();
    document.addEventListener("visibilitychange", get);
    return () => document.removeEventListener("visibilitychange", get);
  }, [demo, write, diaryOpen]);
  // Online-Abgleich: beim Öffnen, bei der Rückkehr und kurz nach jeder Änderung. Ausgeschaltet passiert nichts.
  const [cloudFailed, setCloudFailed] = useState(""), cloudDue = useRef(0);
  const applied = useCallback<Applied>(async (changed) => {
    if (changed.profile) setProfile(loadProfile());
    if (changed.app) setAppState(loadApp());
    await reload();
  }, [reload]);
  const cloudSync = useCallback(() => {
    if (!loadCloud()) return;
    cloudDue.current = Date.now() + CLOUD_EVERY;
    void syncCloud(applied).then(() => setCloudFailed(""), (e) => { write(`Online-Abgleich: ${String(e)}`); setCloudFailed(cloudText(e)); });
  }, [applied, write]);
  const asks = useRef({ day: today, n: 0 }), [noNight, setNoNight] = useState(""), lateNight = noNight !== today && phase === "on" && !!data && !dbError && !demo && !rec && !syncing && nightDue(days.get(today)?.sleep, new Date().getHours(), 0);
  // Der Strap ist morgens oft noch nicht fertig. Die Seite fragt von selbst nach, statt auf das nächste Öffnen zu warten.
  useEffect(() => {
    if (!lateNight) return;
    const t = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      if (asks.current.day !== today) asks.current = { day: today, n: 0 };
      const h = history();
      if (h && nightDue(null, new Date().getHours(), asks.current.n)) { asks.current.n++; void sync(h, write).catch(() => {}); } else setNoNight(today);
    }, NIGHT_WAIT);
    return () => clearInterval(t);
  }, [lateNight, today, history, sync, write]);
  // Von selbst wieder versuchen, sonst stünde die Meldung bis zum nächsten Abruf da.
  useEffect(() => {
    if (!dbError) return;
    write(`Speicher nicht erreichbar: ${dbError}`);
    const again = () => { if (document.visibilityState === "visible") void reload(); }, t = setInterval(again, 5000);
    document.addEventListener("visibilitychange", again);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", again); };
  }, [dbError, reload, write]);
  const readable = !!data && !dbError && !demo, nightCount = data?.nights.length ?? 0;
  // Sobald es etwas zu verlieren gibt.
  useEffect(() => { if (readable && nightCount) void keepStorage(true); }, [readable, nightCount]);
  const reminders = readable ? remindersOf({ now: Date.now() / 1000, stand, backup: app.backup, cloud: !!loadCloud(), nights: nightCount }) : [];
  useEffect(() => {
    if (!readable) return;
    let waiting = true;
    const now = () => { waiting = false; cloudSync(); }, t = setTimeout(now, 4000);
    // Beim Weggehen sofort, was noch wartet. Bei der Rückkehr nur, wenn der letzte Abgleich etwas her ist.
    const turned = () => { if (document.visibilityState === "hidden" ? waiting : Date.now() > cloudDue.current) { clearTimeout(t); now(); } };
    document.addEventListener("visibilitychange", turned);
    return () => { clearTimeout(t); document.removeEventListener("visibilitychange", turned); };
  }, [data, profile, app, readable, cloudSync]);
  // Kurz gewartet, weil nach einem Abruf mehreres nacheinander neu rechnet. Ohne Kopplung passiert nichts.
  useEffect(() => {
    // Ohne lesbaren Speicher sähe es aus, als wäre alles gelöscht.
    if (demo || !data || dbError) return;
    const now = () => void send(days.values(), data.weights).catch((e) => write(`Tagwaage nicht erreicht: ${String(e)}`)), t = setTimeout(now, 1500);
    // Wer gleich zu Tagwaage wechselt, soll dort schon alles finden.
    const leave = () => { if (document.visibilityState === "hidden") now(); };
    document.addEventListener("visibilitychange", leave);
    return () => { clearTimeout(t); document.removeEventListener("visibilitychange", leave); };
  }, [days, demo, data, dbError, write]);
  const empty = !!shown && !shown.nights.length && !shown.workouts.length && !shown.minutes.chunks.size;
  const changeProfile = (p: typeof profile) => { const next = keepPast(profile, p, today); setProfile(next); saveProfile(next); };
  const setDemo = (v: boolean) => { forgetChats(); switchReadings(v); setNotes({}); setDemoState(v); setDay(today); try { localStorage.setItem(DEMO, v ? "1" : "0"); } catch { /* gilt nur jetzt */ } };

  const keep = async (w: Parameters<typeof saveWorkout>[0]) => {
    try { await saveWorkout(w); await clearDraft(); feel("erfolg"); setSaveError(false); await reload(); setDay(dayKey(w.start)); replace(`training/${w.id}`); }
    catch { setSaveError(true); setDraft({ ...w, pausedSince: w.end, saved: w.end }); replace("aktivitaeten"); }
  };

  const store = async (w: Parameters<typeof saveWorkout>[0]) => { await saveWorkout(w.strap ? { ...w, kept: true } : w); await reload(); };
  // Eine geteilte FIT-Datei kommt zur passenden Aktivität. Gibt es die noch nicht, wartet sie auf den nächsten Abruf.
  const home = useMemo(() => (ride ? matchFit([...days.values()].flatMap((d) => [...d.workouts, ...d.small].map((x) => x.workout)).filter((w) => !w.id.startsWith("demo-")), ride) : null), [ride, days]), adding = useRef(false);
  useEffect(() => {
    // Während einer Aufzeichnung springt nichts weg, die Datei kommt danach dran.
    if (!ride || !home || adding.current || rec) return;
    adding.current = true;
    void saveWorkout(addFit(home, ride)).then(reload).then(() => { if (quiet) return setNote(`FIT-Datei zu ${nameOf(home)} übernommen`); feel("erfolg"); setDay(dayKey(home.start)); go(`training/${home.id}`); }, () => setFitNote("Die Datei ließ sich nicht speichern. Teile sie gleich noch einmal.")).finally(() => { adding.current = false; setRide(null); });
  }, [ride, home, reload, rec, quiet, setRide]);
  const fitText = fitNote || (ride && !home && data && !quiet ? `Zur Fahrt vom ${dateShort(dayKey(ride.start))}, ${clock(ride.start)} bis ${clock(ride.end)} Uhr, gibt es noch keine Aktivität. Ruf den Strap ab, dann kommt die Datei von selbst dazu. Bis dahin wartet sie unter Aktivitäten.` : "");
  /** Eine unterbrochene Aktivität geht nicht verloren, wenn die nächste beginnt. */
  const begin = async (sport: string) => {
    if (draft) try { await saveWorkout(toWorkout(draft, draft.pausedSince ?? draft.saved)); setDraft(null); setSaveError(false); void reload(); } catch { setSaveError(true); return goBack(); }
    await endSearch();
    feel("mittel"); recorder.start(sport); replace("aufnahme");
    if (phase === "off" && !paused.current && !demo) resume();
  };
  /** Zeigt den Eintrag sofort und schreibt ihn danach. Mit Beispieldaten bleibt er nur im Arbeitsspeicher. */
  const writeJournal: JournalChange = async (key, change) => {
    if (invented) return setNotes((old) => ({ ...old, [key]: change((key in old ? old[key] : invented.journal[key]) ?? undefined) }));
    const tags = change(stored.current.journal[key]), journal = { ...stored.current.journal };
    if (tags) journal[key] = tags; else delete journal[key];
    edits.current++; stored.current = { ...stored.current, journal }; setData(stored.current);
    try { await saveJournal(key, tags); } catch (e) { await reload(); throw e; }
  };

  // Einmalig: Fest eingetragene Antworten aus Tagwaage werden wieder beweglich.
  useEffect(() => {
    const mark = "pulswerk.tagebuch.lose";
    if (demo || !eaten || !data || localStorage.getItem(mark)) return;
    void Promise.all(Object.entries(loosen(data.journal, eaten)).map(([day, tags]) => writeJournal(day, () => tags))).then(() => { try { localStorage.setItem(mark, "1"); } catch { /* beim nächsten Mal wieder */ } }, () => {});
  }, [demo, eaten, data]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Mit dem jüngsten Gewicht rechnen auch die Kalorien. */
  const writeWeight = async (key: DayKey, kg: number | null) => {
    const latest = latestWeight(await saveWeight(key, kg))?.kg;
    if (latest !== undefined && latest !== profile.weight) changeProfile({ ...profile, weight: latest });
    await reload(); feel("erfolg");
  };

  const [name, id] = path.split("/"), current = days.get(day) ?? days.get(today);
  const tab = HOME_OF[name] ?? name, back = (to: string) => () => goBack(to);
  const pressed = (to: string) => { feel("auswahl"); if (path === to && !to) setDay(today); if (path === to) scrollTo({ top: 0, behavior: calm() ? "auto" : "smooth" }); };
  const recording = !!rec && place.path === "aufnahme", ready = !rec && name === "bereit" && SPORTS.some((x) => x.id === id), full = recording || ready;
  /** Der Coach spricht über die offene Seite. Ohne eigene Werte dort öffnet sich seine eigene. */
  /** Öffnet den Coach, mit einer Einordnung von der Seite gleich mit der Bitte, sie auszuführen. */
  const explain = (c: Card) => { setCard(c); setAsking(path); };
  const talk = () => { if (!empty && !!current && !!shown && name !== "coach") setAsking(path);
    else if (empty) { setNote("Der Coach braucht zuerst Werte von deinem Strap"); if (path !== "") go(""); }
    else if (name !== "coach" || id) go(id === "einrichten" && loadCoachKey() === "" ? path : "coach");
    else if (loadCoachKey() === "") go("coach/einrichten");
    else document.getElementById(COMPOSER)?.focus();
  };
  const glass = useNativeBar({ items: TABS.map(([, title, , symbol]) => ({ title, symbol })), selected: TABS.findIndex(([to]) => to === tab), action: rec ? { symbol: "stop.fill", label: "Zur laufenden Aktivität" } : { symbol: "sparkles", label: "Coach fragen" } },
    (i) => { if (i < 0) return rec ? go("aufnahme") : talk(); pressed(TABS[i][0]); go(TABS[i][0]); }, full);
  /** Wohin es von hier zurückgeht, wenn die Seite direkt geöffnet wurde. */
  const parent = id && (name === "mehr" || name === "coach") ? name : name === "wert" && id in MARKS ? groupOf(id as MarkId) : name === "alter" ? "alter" : name === "einfluss" ? "erholung" : name === "nachtragen" ? "" : HOME_OF[name] ?? "";
  const list = [...days.keys()], spot = current ? list.indexOf(current.key) : -1, dayView = DAY_VIEWS.includes(name) && !empty && !!current;
  useGestures(page, sign, {
    back: !recording && !ROOTS.includes(name) ? () => { withoutMotion(); goBack(parent); } : undefined,
    day: !recording && dayView ? (step) => { const to = list[spot + step]; return to ? () => { flushSync(() => setDay(to)); learned(); } : null; } : undefined,
    refresh: !recording && (dayView || name === "aktivitaeten") ? async () => {
      const h = phase === "on" ? history() : null, key = parseKey(loadKey());
      if (h) await sync(h, write);
      else if (phase === "off" && key && hasBluetooth()) { paused.current = false; await auto(key); }
      else { await reload(); setNote(hasBluetooth() ? "Gespeicherte Werte neu geladen, der Strap ist nicht verbunden" : "Gespeicherte Werte neu geladen, dieser Browser kann kein Bluetooth"); }
    } : undefined,
  });
  // Beim Wechsel der Ansicht sagen Vorleseprogramme die neue Überschrift an, und der Tab trägt ihren Namen.
  const screen = place.path === SHEET ? null : place.path, last = useRef<string | null>(null), loaded = !!data;
  useEffect(() => {
    if (screen === null || !loaded) return;
    const h = document.querySelector<HTMLElement>("main h1"), title = h?.textContent;
    document.title = title && screen ? `${title} · Pulswerk` : "Pulswerk";
    if (last.current !== null && last.current !== screen && h) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
    last.current = screen;
  }, [screen, loaded]);
  const fitDrawer = fitText && <Drawer title="FIT-Datei" close={() => { setFitNote(""); setQuiet(true); }}><p className="text-soft">{fitText}</p>{!fitNote && <button type="button" className={`${secondary} mt-4 w-full`} onClick={() => { setQuiet(true); go("aktivitaeten"); }}>Zu den Aktivitäten</button>}</Drawer>;
  if (rec && recording) {
    return (
      <main className="still fixed inset-0 mx-auto flex max-w-lg flex-col overflow-hidden px-5 pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]">
        <Record screen={wake} rec={rec} bpm={strap.bpm} connected={phase === "on"} connecting={phase === "choosing" || phase === "connecting" || strap.retryAt !== null} profile={profile} rest={restingOf([...days.values()].flatMap((d) => d.sleep ?? []))} tiles={app.tiles} setTiles={(tiles) => changeApp({ ...app, tiles })} connect={tapToConnect} finish={() => { const w = recorder.finish(); if (w) void keep(w); }} discard={() => { void recorder.discard(); replace("aktivitaeten"); }} minimize={back("")} />
      </main>
    );
  }
  if (ready) {
    return (
      <main ref={page} className="mx-auto max-w-lg overflow-x-clip px-5 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <Ready key={id} sport={id} bpm={strap.bpm} connected={phase === "on"} connecting={phase === "choosing" || phase === "connecting"} day={days.get(today)} days={days} last={itemsOf(days).find((i) => i.workout.sport === id)} profile={profile} tiles={app.tiles} setTiles={(tiles) => changeApp({ ...app, tiles })} countdown={app.countdown} screen={wake} unsaved={!!draft} back={back("")} other={() => replace(SHEET)} connect={tapToConnect} begin={() => void begin(id)} />
        {fitDrawer}
      </main>
    );
  }
  const item = name === "training" ? [...days.values()].flatMap((d) => [...d.workouts, ...d.small]).find((w) => w.workout.id === id || w.workout.parts?.includes(id)) : undefined;
  const power = level ?? loadCharge(), battery = power === null ? null : `${power}%`;
  const status = statusOn(profile.status, today);
  const trend = name === "alter" && id === "trend", inside = DETAILS.includes(name) || trend || (name === "wert" && id in MARKS);
  const diary = name === "tagebuch" && !empty;
  const leave = diary ? { label: "Tagebuch schließen", to: "" } : item ? { label: "Zurück", to: "aktivitaeten" } : inside ? { label: ["schlaf", "erholung", "belastung", "gesundheit", "profil"].includes(name) ? "Zurück zur Übersicht" : "Zurück", to: parent } : null;
  return (
    <>
      {leave && <Leave label={leave.label} close={diary} onClick={back(leave.to)} />}
      <header className="mx-auto grid max-w-lg grid-cols-[1fr_auto_1fr] items-center px-4 pt-[max(0.75rem,env(safe-area-inset-top))]">
        {leave ? <span /> : <button type="button" className="glass bubble -ml-1 grid size-11 place-items-center justify-self-start rounded-full" aria-label="Mein Profil" onClick={() => go("profil")}><Avatar className="size-9" icon="size-5.5" /></button>}
        <div>{dayView ? <DayNav day={current.key} first={days.keys().next().value!} onChange={setDay} pick={() => setPicking(path)} /> : item ? <div className="flex items-center gap-2.5" aria-hidden><SportIcon sport={item.workout.sport} className="size-7 shrink-0" /><div className="min-w-0"><p className="max-w-44 truncate text-sm leading-tight caps">{nameOf(item.workout)}</p><p className="text-sm text-soft tabular-nums">{dayName(dayKey(item.workout.start))}, {clock(item.workout.start)} bis {clock(item.workout.end)}</p></div></div> : diary ? <p className="text-sm caps" aria-hidden>Tagebuch</p> : name === "profil" ? <p className="text-sm caps" aria-hidden>Mein Profil</p> : !inside && <p className="font-medium">Pulswerk</p>}</div>
        {diary ? <button type="button" className="glass -mr-1 grid size-11 place-items-center justify-self-end rounded-full" aria-label="Auswählen, was das Tagebuch fragt" onClick={() => setChoosing(true)}><Pencil className="size-5" aria-hidden /></button> : item ? <div className="-mr-1 flex justify-self-end">{!id.startsWith("demo-") && <button type="button" className="glass grid size-11 place-items-center rounded-full" aria-label="Aktivität bearbeiten" aria-haspopup="dialog" onClick={() => setManaging(path)}><Ellipsis className="size-6" aria-hidden /></button>}</div> : <div className="-mr-1 flex gap-1.5 justify-self-end">
          <button type="button" className="glass bubble grid size-11 place-items-center rounded-full" aria-label={`Aktivitätsstatus: ${STATUS.find((x) => x.kind === (status?.kind ?? "aktiv"))!.name}, ändern`} aria-haspopup="dialog" onClick={() => setChecking(path)}><StatusIcon kind={status?.kind ?? "aktiv"} /></button>
          <button type="button" className="glass bubble grid size-11 place-items-center rounded-full" onClick={() => go("mehr")} aria-label={`Strap ${phase === "on" ? `verbunden${battery ? `, Akku ${battery}` : ""}` : phase === "off" ? `nicht verbunden${battery ? `, Akku zuletzt ${battery}` : ""}` : "wird verbunden"}, Einstellungen öffnen`}><span className="relative"><svg viewBox="0 0 24 28" className="h-7 w-6" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden><rect x="5" y="2" width="14" height="24" rx="6" /><rect x="9" y="9" width="6" height="10" rx="1.5" /></svg><span className={`absolute -top-0.5 -right-0.5 size-2.5 rounded-full border-2 border-[#2b373e] ${phase !== "on" ? "bg-field" : power !== null && power <= 15 ? "bg-warm" : "bg-gut"}`} /></span></button>
        </div>}
      </header>
      <div ref={sign} className="pull" aria-hidden><RefreshCw className="size-5" /></div>
      <main ref={page} className="mx-auto flow-root max-w-lg px-4 pb-[calc(10rem+env(safe-area-inset-bottom))]">
        {demo && name !== "mehr" && <p className="mt-3 flex items-center justify-between gap-3 rounded-xl bg-raised px-4 text-sm">Beispieldaten, nicht deine Werte<button type="button" className="min-h-11 underline underline-offset-4" onClick={() => setDemo(false)}>Beenden</button></p>}
        {name !== "mehr" && (!demo || strap.phase !== "off") && <StrapStatus strap={strap} syncing={syncing} late={lateNight} stand={dayView || name === "aktivitaeten" ? stand : null} note={note} connect={tapToConnect} now={() => { paused.current = false; resume(); }} />}
        {hint && dayView && path === "" && <p className="mt-3 flex items-center justify-between gap-3 rounded-xl bg-raised px-4 py-2 text-sm"><span className="min-w-0">Wische seitlich für andere Tage, zieh die Seite herunter zum Aktualisieren. Vom linken Rand wischen geht zurück.</span><button type="button" className="min-h-11 shrink-0 underline underline-offset-4" onClick={learned}>Verstanden</button></p>}
        {dbError && <p role="alert" className="mt-2 text-bad">{/quota/i.test(dbError) ? "Der Speicher ist voll. Mach auf dem Gerät Platz, dann speichert Pulswerk wieder." : IN_APP ? "Pulswerk kommt gerade nicht an deine gespeicherten Daten und versucht es weiter. Bleibt die Meldung, schließ die App ganz und öffne sie neu." : "Dieser Browser speichert nichts. Im privaten Modus gehen Werte beim Schließen verloren."}</p>}
        {saveError && <p role="alert" className="mt-2 text-bad">Die Aktivität ließ sich nicht speichern. Sie liegt noch als Entwurf vor, versuche es gleich noch einmal.</p>}
        {failed.length > 0 && !syncing && dayView && <p className="mt-2 text-sm text-soft">Nicht abrufbar: {failed.join(", ")}. Beim nächsten Abruf versucht Pulswerk es wieder.</p>}
        {IN_APP && !app.asked && !app.notify && stand && !demo && name === "" && <NoticeOffer app={app} setApp={changeApp} />}
        {draft && !rec && (
          <div className="mt-3 rounded-xl bg-panel p-4"><p className="font-semibold">Unterbrochene Aktivität: {sportOf(draft.sport).name}, {timer(activeSeconds({ ...draft, pausedSince: draft.pausedSince ?? draft.saved }, draft.saved))}</p>
            <div className="mt-3 flex flex-wrap gap-2"><button type="button" className={primary} onClick={() => { recorder.continue(draft); setDraft(null); go("aufnahme"); }}>Fortsetzen</button><button type="button" className={secondary} onClick={() => { setDraft(null); void keep(toWorkout(draft, draft.pausedSince ?? draft.saved)); }}>Speichern</button><Confirm className={secondary} label="Verwerfen" question="Diese Aktivität endgültig verwerfen?" yes="Verwerfen" run={() => { setDraft(null); void clearDraft(); }} /></div>
          </div>
        )}
        <Boundary place={path} page>
        {[...DAY_VIEWS, "tagebuch", "plan", "schlafplaner", "ausblick", "coach", "einfluss"].includes(name) && empty && <Welcome demo={() => setDemo(true)} />}
        {dayView && (
          <>
            {name === "" && <Home reminders={reminders} day={current} days={days} data={shown!} profile={profile} today={current.key === today} demo={demo} hidden={app.hidden} recording={!!rec} go={go} board={<Board day={current} days={days} data={shown!} profile={profile} today={current.key === today} chosen={app.board} change={(board) => changeApp({ ...app, board })} go={go} />} />}
            {name === "schlaf" && <SleepView ask={explain} profile={profile} day={current} days={days} data={shown!} today={current.key === today} go={go} />}
            {name === "erholung" && <RecoveryView ask={explain} day={current} days={days} data={shown!} today={current.key === today} go={go} />}
            {name === "belastung" && <StrainView ask={explain} day={current} days={days} data={shown!} profile={profile} go={go} today={current.key === today} />}
            {name === "alter" && (id === "trend" && profile.age !== null ? <AgeTrend day={current} days={days} profile={profile} /> : <AgeView day={current} days={days} profile={profile} weights={shown!.weights} today={today} go={go} />)}
            {name === "gesundheit" && <Health day={current} days={days} go={go} />}
            {name === "stress" && <StressView day={current} days={days} data={shown!} today={current.key === today} />}
            {name === "wert" && id in MARKS && <MarkView id={id as MarkId} day={current} days={days} journal={journalOf(shown!)} today={today} go={replace} open={go} />}
            {name === "wert" && id === "steps" && <StepsView day={current} days={days} data={shown!} profile={profile} today={current.key === today} />}
          </>
        )}
        {name === "gewicht" && shown && <WeightView weights={shown.weights} today={today} known={profile.weight} demo={demo} save={writeWeight} />}
        {name === "profil" && shown && <ProfileView days={days} profile={profile} weights={shown.weights} journal={shown.journal} today={today} demo={demo} go={go} setProfile={changeProfile} openDay={(d, page = "belastung") => { setDay(d); go(page); }} />}
        {name === "tagebuch" && !empty && current && <JournalView from={current.key} today={today} days={days} data={shown!} tracked={profile.habits} demo={demo} choosing={choosing} close={() => setChoosing(false)} choose={(habits) => changeProfile({ ...profile, habits })} save={writeJournal} go={go} />}
        {name === "einfluss" && !empty && shown && <InfluenceView days={days} data={shown} until={today} go={go} />}
        {name === "plan" && !empty && current && <PlanView day={current.key} days={days} profile={profile} setProfile={changeProfile} />}
        {name === "schlafplaner" && !empty && <PlannerView journal={shown?.journal ?? {}} go={go} days={days} today={today} profile={profile} setProfile={changeProfile} />}
        {name === "ausblick" && !empty && shown && days.get(today) && <OutlookView key={String(demo)} day={days.get(today)!} days={days} data={shown} profile={profile} demo={demo} go={go} />}
        {name === "coach" && id === "wissen" && <KnowledgeView />}
        {name === "coach" && id !== "wissen" && !empty && shown && <CoachView key={String(demo)} days={days} data={shown} profile={profile} today={today} demo={demo} back={back("coach")} go={go} setup={id === "einrichten"} />}
        {name === "nachtragen" && <AddPast recent={recentSports(days, 1)} save={async (w) => { await store(w); setDay(dayKey(w.start)); replace(`training/${w.id}`); }} />}
        {name === "aktivitaeten" && <Activities stand={demo ? null : stand} waiting={ride && !home ? { ride, create: async () => { const w = workoutFromFit(ride); await store(w); setRide(null); feel("erfolg"); setDay(dayKey(w.start)); go(`training/${w.id}`); }, drop: () => setRide(null) } : null} days={days} go={go} recording={!!rec} today={today} filter={filter} setFilter={setFilter} />}
        {name === "training" && shown && (item ? <Detail key={id} small={[...days.values()].some((d) => d.small.includes(item))} menu={managing === path} closeMenu={() => setManaging(null)} minutes={shown.minutes} reading={<WorkoutReading item={item} days={days} data={shown} profile={profile} demo={demo} go={go} />} item={item} days={days} profile={profile} change={id.startsWith("demo-") ? undefined : store} remove={id.startsWith("demo-") ? undefined : async () => { await deleteWorkout(item.workout.id, item.workout.parts); back("aktivitaeten")(); await reload(); }} /> : <Missing title="Aktivität nicht gefunden" text="Diese Aktivität gibt es nicht mehr." to="aktivitaeten" label="Zu den Aktivitäten" back={back("aktivitaeten")} />)}
        {name === "mehr" && <More key={id ?? ""} weights={data?.weights ?? {}} page={id ?? ""} go={go} charge={power} stand={stand} app={app} setApp={changeApp} days={days} strap={strap} syncing={syncing} sync={() => { const h = history(); if (h) void sync(h, write).catch(() => {}); }} profile={profile} setProfile={changeProfile} demo={demo} setDemo={setDemo} applied={applied} cloudFailed={cloudFailed} reload={reload} onConnect={() => { paused.current = false; }} onDisconnect={() => { paused.current = true; }} />}
        {!shown && <Loading />}
        {!VIEWS.includes(name) && (name === "bereit" && rec ? <Missing title="Es läuft schon eine Aktivität" text="Beende sie zuerst, dann kannst du die nächste starten." to="aufnahme" label="Zur laufenden Aktivität" back={back("")} /> : <Missing title="Seite nicht gefunden" text="Diese Seite gibt es nicht." to="" label="Zur Übersicht" back={back("")} />)}
        {dayView && name === "wert" && !(id in MARKS) && <Missing title="Seite nicht gefunden" text="Diesen Wert gibt es nicht." to="" label="Zur Übersicht" back={back("")} />}
        </Boundary>
      </main>
      {fitDrawer}
      {place.path === SHEET && !rec && <Drawer title="Was machst du?" close={back("")}><Start recent={recentSports(days, 4)} begin={(sport) => replace(`bereit/${sport}`)} /></Drawer>}
      {asking === path && current && shown && <CoachSheet path={path} day={current} days={days} data={shown} profile={profile} today={today} demo={demo} go={go} card={card} close={() => { setAsking(null); setCard(null); }} />}
      {checking === path && <StatusSheet now={status} today={today} save={(kind, until) => changeProfile({ ...profile, status: withStatus(profile.status, today, kind, until) })} close={() => setChecking(null)} />}
      {picking === path && dayView && <Drawer title="Tag wählen" close={() => setPicking(null)}><Calendar day={current.key} first={list[0]} today={today} days={days} pick={(d) => { setDay(d); setPicking(null); }} /></Drawer>}
      <div className="bar pointer-events-none fixed inset-x-0 bottom-0 z-10 bg-linear-to-t from-ground via-ground/85 to-transparent px-3 pt-8 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="pointer-events-auto mx-auto max-w-lg">
          {rec && <RecordingBar rec={rec} />}
          {glass ? <div className="h-14" /> : <div className="flex gap-2">
            <nav className="grid min-w-0 flex-1 grid-cols-3 rounded-3xl bg-[#323c43] px-1" aria-label="Bereiche">
              {TABS.map(([to, label, Icon]) => <a key={to} href={`#/${to}`} aria-current={tab === to ? "page" : undefined} onClick={() => pressed(to)} className={`flex min-h-16 min-w-0 flex-col items-center justify-center gap-1 text-sm font-medium max-[350px]:text-sm max-[350px]:tracking-tight ${tab === to ? "text-ink" : "text-soft"}`}><Icon className="size-6" strokeWidth={tab === to ? 2.4 : 1.8} aria-hidden />{label}</a>)}
            </nav>
            <button type="button" className="grid size-[64px] shrink-0 place-items-center rounded-3xl bg-[#323c43]" aria-label={rec ? "Zur laufenden Aktivität" : "Coach fragen"} onClick={() => (rec ? go("aufnahme") : talk())}><span className="grid size-[40px] place-items-center rounded-full border-2 border-strain">{rec ? <Square className="size-4 fill-current" /> : <Sparkles className="size-5" />}</span></button>
          </div>}
        </div>
      </div>
    </>
  );
}

function RecordingBar({ rec }: { rec: Recording }) {
  const now = useClock();
  return <button type="button" className="mb-2 flex min-h-12 w-full items-center justify-between rounded-2xl bg-strain px-5 text-ground" onClick={() => go("aufnahme")}><span className="font-medium">{sportOf(rec.draft.sport).name}{rec.draft.pausedSince !== null && ", Pause"}</span><span className="figure text-base">{timer(activeSeconds(rec.draft, now))}</span></button>;
}

function Missing({ title, text, to, label, back }: { title: string; text: string; to: string; label: string; back: () => void }) {
  return <><Back onClick={back} /><h1 className="mt-2 text-3xl font-medium">{title}</h1><p className="mt-2 text-soft">{text}</p><button type="button" className={`${primary} mt-5 w-full`} onClick={() => go(to)}>{label}</button></>;
}
/** Erscheint erst, wenn das Laden spürbar dauert. */
function Loading() {
  const [slow, setSlow] = useState(false);
  useEffect(() => { const t = setTimeout(() => setSlow(true), 300); return () => clearTimeout(t); }, []);
  return <p role="status" className="pt-24 text-center text-soft">{slow && "Deine Werte werden geladen …"}</p>;
}

function Welcome({ demo }: { demo: () => void }) {
  const can = hasBluetooth();
  return (
    <div className="mt-10">
      <h1 className="text-3xl font-medium">Schlaf, Erholung und Belastung aus deinem Helio Strap</h1>
      <p className="mt-3 text-base text-soft">{can ? "Verbinde den Strap, dann holt Pulswerk deine Werte per Bluetooth. Nach sieben Nächten kennt es dein Übliches und zeigt die Erholung." : "Dieser Browser kann kein Bluetooth. Für deinen Strap öffne diese Seite auf dem iPhone in Bluefy oder nutze die Pulswerk-App. Hier kannst du dir alles mit Beispieldaten ansehen und Aktivitäten mit GPS aufzeichnen."}</p>
      <div className="mt-6 grid gap-3">{can && <button type="button" className={primary} onClick={() => go("mehr/strap")}>Strap verbinden</button>}<button type="button" className={can ? secondary : primary} onClick={demo}>Mit Beispieldaten ansehen</button><button type="button" className={secondary} onClick={() => go("start")}>Aktivität aufzeichnen</button>{!can && <a className={`${button} text-soft`} href={BLUEFY}>Bluefy laden</a>}</div>
    </div>
  );
}
