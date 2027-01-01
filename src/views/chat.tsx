import { ArrowDown, ArrowUp, BookmarkCheck, Brain, Check, ChevronRight, Copy, Plus, Sparkles, Square, SquarePen } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { blocksOf, briefing } from "../lib/briefing";
import { ask, askAgain, BAD_KEY, cardQuestion, chatNow, draftOf, dropChats, keepDraft, loadCoachKey, newChat, openSaved, stopCoach, switchChat, useCoach, type Card, type Source } from "../lib/coach";
import { agoOf, titleOf, useChatLog } from "../lib/chatlog";
import { clock } from "../lib/format";
import { feel } from "../lib/haptics";
import { calm } from "../lib/nav";
import { focusOf, opinionOf } from "../lib/focus";
import { sourceOf } from "../lib/lookup";
import type { Day } from "../lib/metrics";
import type { Data, DayKey, Profile } from "../lib/model";
import { Drawer } from "../ui/drawer";
import { Confirm, primary, quiet, secondary } from "../ui/parts";

/** Zum Nachhaken, falls die Antwort keine eigenen Vorschläge mitbringt. */
const MORE = ["Was heißt das für heute?", "Welche Zahlen stützen das?", "Was soll ich als Erstes ändern?"];

/** Setzt `**fett**` um. Beim Mitlesen kann das Ende noch fehlen. */
const Rich = ({ text }: { text: string }) => <>{text.split("**").map((part, i) => (i % 2 ? <b key={i} className="font-semibold text-ink">{part}</b> : part))}</>;
const Points = ({ children }: { children: ReactNode }) => <ul className="list-disc space-y-1 pl-6 marker:text-soft">{children}</ul>;
/** Fließtext wie in einer Nachricht, ohne Karten: Absätze, Überschriften in Fett, Punkte mit fettem Stichwort. */
const Answer = ({ text }: { text: string }) => <>{blocksOf(text).map((b, i) => "text" in b ? <p key={i} className="text-pretty"><Rich text={b.text} /></p>
  : "head" in b ? <h3 key={i} className="text-[1.0625rem] font-semibold">{b.head}</h3>
  : "facts" in b ? <Points key={i}>{b.facts.map((f) => <li key={f.name}><b className="font-semibold">{f.name}:</b> {f.value}{f.note && `, ${f.note}`}</li>)}</Points>
  : <Points key={i}>{b.list.map((x, n) => <li key={n}><Rich text={x} /></li>)}</Points>)}</>;

/** Wie lange er gebraucht hat. Aufgeklappt steht da, was er in den Daten nachgesehen hat. */
function Thought({ seconds, looked }: { seconds: number; looked?: string[] }) {
  const text = `Für ${seconds} ${seconds === 1 ? "Sekunde" : "Sekunden"} nachgedacht.`;
  if (!looked) return <p className="text-base text-soft">{text}</p>;
  return <details className="group text-base text-soft"><summary className="-my-2 flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">{text}<ChevronRight className="size-5 shrink-0 transition-transform group-open:rotate-90" aria-hidden /></summary><p className="pt-2">Nachgesehen: {looked.join("; ")}.</p></details>;
}
/** Unter jeder fertigen Antwort: kopieren, rechts die Uhrzeit. */
function Below({ text, at, spare }: { text: string; at: number; spare?: boolean }) {
  const [done, setDone] = useState(false);
  const copy = () => void navigator.clipboard.writeText(text.replaceAll("**", "").replace(/^## /gm, "")).then(() => { feel("erfolg"); setDone(true); setTimeout(() => setDone(false), 2000); }, () => {});
  return <div className="flex items-center justify-between text-sm text-soft"><button type="button" className="-ml-3 grid size-11 place-items-center" aria-label={done ? "Kopiert" : "Antwort kopieren"} onClick={copy}>{done ? <Check className="size-5" aria-hidden /> : <Copy className="size-5" aria-hidden />}</button><span className="tabular-nums">{spare && "Kleineres Modell · "}{clock(at)}</span></div>;
}

/** Das Gespräch samt Vorschlägen zum Antippen unter der letzten Antwort. */
export function Turns({ source, send, renew, always }: { source: Source; send: (question: string) => void; /** Führt zum Eintragen eines neuen Schlüssels. */ renew: () => void; /** Steht immer vorn, bis es gefragt wurde. */ always?: string }) {
  const { turns, busy } = useCoach(), last = turns.at(-1), fresh = (q: string) => !turns.some((t) => t.text === q), next = [...(always && fresh(always) ? [always] : []), ...(last?.next?.length ? last.next : MORE.filter(fresh))], asked = turns.findLastIndex((t) => t.who === "du");
  return (
    <>
      <ol className="space-y-6 text-[1.0625rem] leading-6" aria-live="polite" aria-busy={busy}>
        {turns.map((t, i) => t.who === "du"
          ? <li key={i} data-asked={i === asked || undefined} className="ml-auto w-fit max-w-[82%] rounded-[1.375rem] bg-raised px-4 py-3 wrap-anywhere whitespace-pre-wrap">{t.text}</li>
          : <li key={i} className="space-y-4 wrap-anywhere select-text">{t.text && t.thought !== undefined && <Thought seconds={t.thought} looked={t.looked} />}<Answer text={t.text} />{!t.text && !t.note && <p className="text-soft">Denkt nach …</p>}{t.note && <p className="text-soft">{t.note}</p>}{t.learned && <p className="flex gap-2 text-sm text-soft"><BookmarkCheck className="mt-0.5 size-4 shrink-0" aria-hidden /><span>Gemerkt: {t.learned.join(" · ")}</span></p>}{t.failed && !busy && i === turns.length - 1 && <div className="flex flex-wrap gap-2">{t.note === BAD_KEY && <button type="button" className={primary} onClick={renew}>Schlüssel neu eintragen</button>}<button type="button" className={secondary} onClick={() => askAgain(source)}>Erneut fragen</button></div>}{t.text && t.at !== undefined && <Below text={t.text} at={t.at} spare={t.spare} />}</li>)}
      </ol>
      {!busy && last?.who === "coach" && !last.failed && next.length > 0 && <ul className="mt-3 flex flex-wrap gap-2" aria-label="Vorschläge">{next.map((q) => <li key={q}><button type="button" className="min-h-11 rounded-full bg-raised px-4 py-2 text-left font-medium active:opacity-80" onClick={() => send(q)}>{q}</button></li>)}</ul>}
    </>
  );
}

export const COMPOSER = "nachricht";
/** Das Feld wächst mit, damit auch Diktiertes vor dem Senden ganz zu sehen ist. Der Entwurf bleibt beim Schließen erhalten. `children` stehen links daneben. */
export function Composer({ busy, about, send, typing, children }: { busy: boolean; about: string | null; send: (question: string) => void; /** Ob schon etwas im Feld steht. */ typing?: (some: boolean) => void; children?: ReactNode }) {
  const [text, setText] = useState(() => draftOf(about)), field = useRef<HTMLTextAreaElement>(null), sent = useRef(0), write = (t: string) => { setText(t); keepDraft(about, t); }, idle = !busy && !text.trim();
  const some = text.trim() !== "", from = useRef<{ x: number; y: number } | null>(null);
  useLayoutEffect(() => { typing?.(some); }, [some]); // eslint-disable-line react-hooks/exhaustive-deps
  const done = () => { if (busy || !text.trim()) return; sent.current = Date.now(); send(text); write(""); };
  useLayoutEffect(() => { const f = field.current!; f.style.height = "auto"; f.style.height = `${f.scrollHeight}px`; }, [text]);
  return (
    <form className={`chat-glass flex items-end rounded-[1.75rem] p-1.5 focus-within:border-soft ${children ? "" : "pl-4"}`} onSubmit={(e) => { e.preventDefault(); done(); }}>
      {children}
      <textarea ref={field} id={COMPOSER} onTouchStart={(e) => { from.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }}
        // Im Fenster rückt das Feld selbst über die Tastatur. Ohne das schöbe iOS vorher die ganze Seite hoch.
        onTouchEnd={(e) => { const f = field.current!, a = from.current, t = e.changedTouches[0]; if (a && Math.hypot(t.clientX - a.x, t.clientY - a.y) < 10 && document.activeElement !== f && f.closest("dialog")) { e.preventDefault(); f.focus({ preventScroll: true }); f.setSelectionRange(f.value.length, f.value.length); } }} rows={1} value={text} aria-label="Deine Nachricht" placeholder="Frag den Coach etwas" onChange={(e) => write(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); done(); } }} className="block max-h-38 min-h-11 min-w-0 flex-1 resize-none bg-transparent px-1 py-2.5 text-[1.0625rem] leading-6 outline-none placeholder:text-soft" />
      {/* Ein Knopf für beides, so behält er den Fokus. Ein Doppeltipp beim Senden bricht nichts ab. */}
      <button type="button" className="grid size-11 shrink-0 place-items-center" aria-label={busy ? "Antwort abbrechen" : "Nachricht senden"} aria-disabled={idle || undefined} onClick={() => { if (!busy) done(); else if (Date.now() - sent.current > 600) stopCoach(); }}><span className={`grid size-9 place-items-center rounded-full ${busy ? "bg-raised" : "bg-ink text-ground"} ${idle ? "opacity-50" : ""}`}>{busy ? <Square className="size-4 fill-current" aria-hidden /> : <ArrowUp className="size-5" strokeWidth={2.5} aria-hidden />}</span></button>
    </form>
  );
}

/** Frühere Gespräche, neueste zuerst. */
function Chats({ demo, now, pick, fresh, knows }: { demo: boolean; /** Das offene Gespräch. */ now: string; pick: () => void; fresh: () => void; knows: () => void }) {
  const list = useChatLog().filter((c) => !!c.demo === demo);
  return <>
    <h2 className="px-4 pt-6 pb-2 text-sm font-medium text-soft">Chats</h2>
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-3">
      {list.length ? <><ul>{list.map((c) => <li key={c.id}><button type="button" aria-current={c.id === now || undefined} className={`block min-h-14 w-full rounded-2xl px-2 py-2 text-left active:bg-raised ${c.id === now ? "bg-raised" : ""}`} onClick={() => { openSaved(c); pick(); }}><span className="block truncate font-medium">{titleOf(c)}</span><span className="block text-sm text-soft">{agoOf(c.at)}</span></button></li>)}</ul>
        <div className="px-2 pt-2"><Confirm className={`${quiet} text-sm`} label="Alle löschen" question="Alle Chats löschen?" yes="Löschen" run={dropChats} /></div></>
        : <p className="px-2 text-soft">Noch keine. Hier stehen später deine Gespräche mit dem Coach.</p>}
    </div>
    <div className="flex items-center justify-between gap-2 px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
      {demo ? <span /> : <button type="button" className="chat-glass grid size-11 shrink-0 place-items-center rounded-full" aria-label="Was der Coach über dich weiß" onClick={knows}><Brain className="size-5" aria-hidden /></button>}
      <button type="button" className="chat-glass flex h-11 items-center gap-2 rounded-full px-4 font-medium" aria-label="Neuer Chat" onClick={fresh}><SquarePen className="size-5" aria-hidden />Chat</button>
    </div>
  </>;
}

/** Der Coach zu der Seite, die gerade offen ist. Er wartet auf eine Frage, die erste Anregung ist immer seine Meinung zu dieser Seite. */
export function CoachSheet({ path, day, days, data, profile, today, demo, card, go, close }: { /** Diese Einordnung führt er gleich beim Öffnen aus. */ card: Card | null; path: string; day: Day; days: Map<DayKey, Day>; data: Data; profile: Profile; today: DayKey; demo: boolean; go: (to: string) => void; close: () => void }) {
  const { busy, turns, about, id: open } = useCoach(), on = loadCoachKey() !== "", list = useRef<HTMLDivElement>(null), follow = useRef(true), focus = useMemo(() => focusOf(path, day, days, data, profile, today), [path, day, days, data, profile, today]);
  const opinion = opinionOf(path, focus.title, day.key, today), page = path.split("/").at(-1);
  // Zwei allgemeine dazu. Auf der Erholungsseite stünde die erste sonst fast doppelt da.
  const ideas = useMemo(() => [opinion, ...briefing(days, data, profile, today).questions.filter((q) => page !== "erholung" || !q.includes("Erholung")).slice(0, 2)], [opinion, page, days, data, profile, today]);
  // Die Seite steht hinten, damit der lange vordere Teil bei jeder Frage gleich bleibt und Groq ihn nur einmal zählt.
  const source = sourceOf({ days, data, profile, today, demo }, `Gerade offen ist die Seite „${focus.title}“. Sie ist nur gemeint, wenn eine Frage offen lässt, worum es geht.\n${focus.facts}`);
  const id = `${demo ? "beispiel " : ""}${focus.id}`;
  useLayoutEffect(() => {
    if (!on) return;
    switchChat(id);
    // Steht die Antwort darauf schon da, reicht sie.
    const { busy: taken, turns: old } = chatNow(), q = card && cardQuestion(card), at = old.findLastIndex((t) => t.text === q);
    if (q && !taken && (at < 0 || old[at + 1]?.failed)) void ask(q, source, false, card);
  }, [on, id]); // eslint-disable-line react-hooks/exhaustive-deps
  // Die letzte Frage rückt nach oben und bleibt dort, während die Antwort darunter wächst. Wer selbst scrollt, behält seine Stelle.
  const length = turns.at(-1)?.text.length ?? 0;
  useEffect(() => { follow.current = true; }, [turns.length]);
  useEffect(() => { if (follow.current) list.current?.querySelector("[data-asked]")?.scrollIntoView({ block: "start" }); }, [turns.length, length, busy]);
  const free = () => { follow.current = false; }, setup = () => { close(); go("coach/einrichten"); };
  const [opened, setOpened] = useState<boolean | null>(null), [typed, setTyped] = useState(false), shown = opened ?? (!turns.length && !typed), [below, setBelow] = useState(false), end = useRef<HTMLDivElement>(null);
  const send = (q: string) => { if (q.trim() && !busy) { setOpened(null); void ask(q.trim(), source, q === opinion); } };
  // Zum Ende springt ein Knopf, sobald es unter dem Eingabefeld weitergeht.
  useEffect(() => {
    const e = end.current, box = e?.closest("[data-scroller]"), foot = e?.closest("dialog")?.querySelector(".drawer-foot");
    if (!e || !box || !foot) return;
    const look = () => setBelow(e.getBoundingClientRect().top > foot.getBoundingClientRect().top + 8), size = new ResizeObserver(look);
    size.observe(e.parentElement!); size.observe(foot); box.addEventListener("scroll", look, { passive: true }); foot.addEventListener("transitionend", look);
    return () => { size.disconnect(); box.removeEventListener("scroll", look); foot.removeEventListener("transitionend", look); };
  }, [turns.length > 0]); // eslint-disable-line react-hooks/exhaustive-deps
  const [past, setPast] = useState(false), fresh = () => { setOpened(null); newChat(); };
  const round = "chat-glass grid size-11 shrink-0 place-items-center rounded-full";
  return (
    <Drawer title="Coach" close={close} tall
      side={on ? { open: past, close: () => setPast(false), label: "Chats", content: <Chats demo={demo} now={open} pick={() => { setOpened(null); setPast(false); }} fresh={() => { fresh(); setPast(false); }} knows={() => { close(); go("coach/wissen"); }} /> } : undefined}
      top={<>{on && <button type="button" data-opens-side className={round} aria-label="Frühere Chats" aria-expanded={past} onClick={() => { (document.activeElement as HTMLElement | null)?.blur(); setPast(true); }}><span className="grid gap-1.5" aria-hidden><span className="block h-0.5 w-5 rounded-full bg-ink" /><span className="block h-0.5 w-3.5 rounded-full bg-ink" /></span></button>}
        <p className="chat-glass flex h-11 min-w-0 flex-1 items-center gap-2.5 rounded-full px-4 font-medium"><Sparkles className="size-5 shrink-0" aria-hidden /><span className="truncate">{focus.title}</span></p>
        {on && turns.length > 0 && !busy && <button type="button" className={round} aria-label="Neu beginnen" onClick={fresh}><SquarePen className="size-5" aria-hidden /></button>}</>}
      foot={on && <div className="relative space-y-2">
        {below && turns.length > 0 && !shown && <button type="button" className={`${round} absolute! -top-13 left-1/2 -translate-x-1/2`} aria-label="Zum Ende" onClick={() => { free(); end.current?.scrollIntoView({ block: "end", behavior: calm() ? "auto" : "smooth" }); }}><ArrowDown className="size-5" aria-hidden /></button>}
        <ul className="ideas max-h-[max(3.5rem,calc(var(--seen,100dvh)-13rem))] space-y-2 overflow-y-auto" data-away={!shown || undefined} inert={!shown} aria-label="Vorschläge">{ideas.map((q, i) => <li key={q}><button type="button" className="chat-glass flex min-h-12 w-full items-center gap-3 rounded-[1.375rem] px-4 py-2.5 text-left active:opacity-80" onClick={() => send(q)}>{!i && <Sparkles className="size-5 shrink-0" aria-hidden />}<span className={`min-w-0 flex-1 ${i ? "" : "font-medium"}`}>{q}</span></button></li>)}</ul>
        <Composer key={about} about={about} busy={busy} send={send} typing={(some) => { setTyped(some); if (some) setOpened(null); }}>
          <button type="button" className="grid size-11 shrink-0 place-items-center" aria-label="Vorschläge" aria-expanded={shown} onClick={() => setOpened(!shown)}><Plus className={`size-6 transition-transform ${shown ? "rotate-45" : ""}`} aria-hidden /></button>
        </Composer></div>}>
      {!on ? <><p className="text-[1.0625rem] leading-6 text-pretty">Der Coach ordnet dir ein, was du gerade siehst, und beantwortet Fragen dazu. Dafür braucht er eine KI, die du einmal einschaltest.</p><button type="button" className={`${primary} mt-5 w-full`} onClick={setup}>Coach einschalten</button></>
        : turns.length ? <div ref={list} onWheel={free} onTouchMove={free}><Turns source={source} send={send} renew={setup} always={opinion} /><div ref={end} className="h-px" /></div>
        : <div className="chat-hello text-center"><p className="text-3xl font-medium text-balance">Was möchtest du wissen?</p><p className="mx-auto mt-3 max-w-72 text-sm text-soft">Antworten können falsch sein und ersetzen keine ärztliche Beratung.</p></div>}
    </Drawer>
  );
}
