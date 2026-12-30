// Fehlersuche: Warum bleibt das Fenster „Was machst du?“ im Simulator unsichtbar? Nie in der ausgelieferten App.
localStorage.setItem("pulswerk.beispiel", "1");
localStorage.setItem("pulswerk.gesten", "1");
const cases = [
  ["1 wie ausgeliefert", ""],
  ["2 body ohne Mindesthöhe", "body{min-height:0!important}"],
  ["3 Verlauf fest 60rem", "body::before{height:60rem!important}"],
  ["4 beides wie früher", "body{min-height:0!important}body::before{height:60rem!important}"],
  ["5 ohne Schleier", "body::after{animation:none!important}"],
  ["6 Seite nicht gesperrt", "html{overflow:visible!important}"],
  ["7 ohne Glas", ".drawer{-apple-visual-effect:none!important;background:#1d2529!important}"],
  ["8 ohne Animation", ".drawer,.drawer::backdrop{animation:none!important}"],
  ["9 wie ausgeliefert", ""],
];
let frames = 0;
const count = () => { frames++; requestAnimationFrame(count); };
requestAnimationFrame(count);
addEventListener("load", () => setTimeout(() => {
  const css = document.head.appendChild(document.createElement("style"));
  const box = Object.assign(document.createElement("pre"), { style: "position:fixed;inset:7rem 0 auto;z-index:99;background:#fff;color:#000;padding:.5rem;font-size:11px;white-space:pre-wrap" });
  document.body.append(box);
  let i = -1, since = 0;
  const next = () => {
    if (++i >= cases.length) return;
    if (i) history.back();
    setTimeout(() => { css.textContent = cases[i][1]; since = Date.now(); location.hash = "#/start"; }, 1500);
  };
  setInterval(() => {
    const d = document.querySelector("dialog"), r = d?.getBoundingClientRect(), a = document.getAnimations().map((x) => `${x.animationName ?? x.constructor.name} ${x.playState} ${x.currentTime} ${x.pending}`);
    box.textContent = `${cases[i]?.[0]}, ${Math.round((Date.now() - since) / 1000)} s, Bilder/s ${frames}\nZeit ${Math.round(document.timeline.currentTime)} / ${Math.round(performance.now())}, sichtbar ${document.visibilityState}\n${d ? `offen ${d.open}, ${r.x | 0} ${r.y | 0} ${r.width | 0} ${r.height | 0}, ${getComputedStyle(d).display} ${getComputedStyle(d).opacity} ${getComputedStyle(d).transform}` : "kein Fenster"}\n${a.join("\n")}`;
    frames = 0;
  }, 1000);
  location.hash = "#/mehr"; setTimeout(() => { location.hash = "#/"; }, 1500);
  setTimeout(() => { next(); setInterval(next, 12000); }, 4000);
}, 6000));
