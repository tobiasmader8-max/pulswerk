// Nur für die Bilder aus dem Simulator, nie in der ausgelieferten App.
localStorage.setItem("pulswerk.beispiel", "1");
localStorage.setItem("pulswerk.gesten", "1");
const steps = [() => scrollTo(0, 0), () => { location.hash = "#/start"; }, () => { history.back(); setTimeout(() => { location.hash = "#/bereit/strength"; }, 600); }, () => { location.hash = "#/mehr"; }, () => { location.hash = "#/wert/steps"; }, () => { location.hash = "#/"; setTimeout(() => scrollTo(0, 700), 1500); }];
let step = 0;
setInterval(() => { steps[step++ % steps.length](); }, 24000);
