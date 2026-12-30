// Nur für die Bilder aus dem Simulator, nie in der ausgelieferten App.
localStorage.setItem("pulswerk.beispiel", "1");
localStorage.setItem("pulswerk.gesten", "1");
// Ohne Signatur gibt es kein Apple Health. Die App muss das melden, nicht abstürzen.
const health = () => {
  const box = Object.assign(document.createElement("p"), { style: "position:fixed;inset:45% 0 auto;z-index:99;background:#fff;color:#000;padding:1rem" });
  window.Capacitor.nativePromise("Pulswerk", "healthOpen", {}).then((r) => JSON.stringify(r), (e) => `Fehler: ${e.message}`).then((t) => { box.textContent = `Health: ${t}`; document.body.append(box); setTimeout(() => box.remove(), 18000); });
};
const steps = [health, () => { location.hash = "#/start"; }, () => { history.back(); setTimeout(() => { location.hash = "#/bereit/strength"; }, 600); }, () => { location.hash = "#/mehr"; }, () => { location.hash = "#/wert/steps"; }, () => { location.hash = "#/"; setTimeout(() => scrollTo(0, 700), 1500); }, () => {
  // Zuletzt eine Aufnahme mit erfundenen Werten, für Sperrbildschirm und Dynamic Island.
  const cap = window.Capacitor, send = cap.nativePromise;
  cap.nativePromise = (plugin, method, o) => send.call(cap, plugin, method, method === "live" ? { ...o, name: "Laufen", symbol: "figure.run", start: Date.now() / 1000 - 1934, bpm: 148, zone: 3, facts: [{ label: "Strecke", value: "5,87", unit: "km" }, { label: "Tempo", value: "5:12", unit: "min/km" }] } : o);
  location.hash = "#/bereit/strength";
  setTimeout(() => { [...document.querySelectorAll("button")].find((b) => /^\s*Starten/i.test(b.textContent))?.click(); }, 2500);
}];
let step = 0;
const run = setInterval(() => { steps[step++](); if (step === steps.length) clearInterval(run); }, 24000);
