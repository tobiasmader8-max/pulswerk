import { createRoot } from "react-dom/client";
import "@fontsource/barlow/latin-400.css";
import "@fontsource/barlow/latin-500.css";
import "@fontsource/barlow/latin-600.css";
import "@fontsource/barlow-semi-condensed/latin-700.css";
import { App } from "./App";
import { keepFresh } from "./lib/fresh";
import { Boundary } from "./ui/boundary";
import "./index.css";

// Die iPhone-App bringt ihre Dateien schon mit. Manche Browser, etwa Bluefy, bieten Service Worker vielleicht nicht an.
if (import.meta.env.PROD && import.meta.env.MODE !== "app" && "serviceWorker" in navigator) void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {});
if (import.meta.env.PROD && import.meta.env.MODE !== "app") keepFresh();

createRoot(document.getElementById("root")!).render(<Boundary><App /></Boundary>);
