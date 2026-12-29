// Nur für die Bilder aus dem Simulator, nie in der ausgelieferten App.
localStorage.setItem("pulswerk.beispiel", "1");
localStorage.setItem("pulswerk.gesten", "1");
const steps = [() => scrollTo(0, 0), () => scrollTo(0, 560), () => { location.hash = "#/aktivitaeten"; }, () => { location.hash = "#/start"; }, () => { history.back(); setTimeout(() => { location.hash = "#/schlaf"; }, 600); setTimeout(() => scrollTo(0, 400), 1800); }, () => { location.hash = "#/"; setTimeout(() => scrollTo(0, 1000), 1500); }];
let step = 0;
setInterval(() => { steps[step++ % steps.length](); }, 24000);
