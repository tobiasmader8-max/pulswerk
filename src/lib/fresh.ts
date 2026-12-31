const TRIED = "pulswerk.fassung";
/** Der Name der Startdatei wechselt mit jeder Fassung. */
export const entryOf = (html: string) => /assets\/index-[\w-]+\.js/.exec(html)?.[0] ?? null;

/** Browser halten die Startseite bis zu zehn Minuten fest. Fragt am Speicher vorbei nach und erneuert ihn dabei, sodass spätestens das nächste Öffnen die neue Fassung zeigt. */
async function newer() {
  const own = entryOf(document.querySelector<HTMLScriptElement>("script[type=module][src]")?.src ?? "");
  if (!own) return null;
  const answer = await fetch(location.pathname + location.search, { cache: "reload" }), now = answer.ok ? entryOf(await answer.text()) : null;
  return now && now !== own ? now : null;
}

/** Lädt gleich nach dem Öffnen neu, wenn es eine neue Fassung gibt. Später nie von selbst, damit nichts unter den Fingern verschwindet. */
export function keepFresh() {
  let touched = false;
  const begun = Date.now(), look = () => newer().catch(() => null);
  addEventListener("pointerdown", () => { touched = true; }, { once: true, capture: true });
  void look().then((now) => {
    // Je Fassung nur ein Versuch, sonst lüde die Seite endlos.
    if (!now || touched || Date.now() - begun > 5000 || sessionStorage.getItem(TRIED) === now) return;
    sessionStorage.setItem(TRIED, now);
    location.reload();
  }).catch(() => {});
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") void look(); });
}
