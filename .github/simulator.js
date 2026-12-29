// Nur für die Bilder aus dem Simulator, nie in der ausgelieferten App.
localStorage.setItem("pulswerk.beispiel", "1");
localStorage.setItem("pulswerk.gesten", "1");
const steps = [() => scrollTo(0, 0), () => scrollTo(0, 700), () => { location.hash = "#/aktivitaeten"; }, () => { location.hash = "#/start"; }, () => { location.hash = "#/mehr"; }];
let step = 0;
setInterval(() => { steps[step++ % steps.length](); }, 20000);
