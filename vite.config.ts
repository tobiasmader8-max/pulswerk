import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { createHash } from "node:crypto";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";
import { FIBONACCI, spacing } from "./spacing";

/** Nur im Build: Erlaubt sind nur Satellitenbilder von Esri und Anfragen an Groq oder APInex, die erst der eingeschaltete Coach stellt, und nach dem Koppeln der Zwischenspeicher für Tagwaage. An andere Server kann die Seite nichts schicken. */
const csp: Plugin = {
  name: "csp",
  apply: "build",
  transformIndexHtml: () => [
    {
      tag: "meta",
      injectTo: "head-prepend",
      attrs: {
        "http-equiv": "Content-Security-Policy",
        content: "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: https://server.arcgisonline.com; font-src 'self'; connect-src 'self' https://api.groq.com https://api.apinex.bond https://training-bruecke.netlify.app; worker-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'",
      },
    },
  ],
};

/** Hält die Website für den Start ohne Netz bereit. Online kommt die Seite immer frisch, damit neue Fassungen sofort da sind. */
const worker = (files: string[], entry: string) => `const CACHE = "pulswerk-${createHash("sha256").update(files.join()).digest("hex").slice(0, 12)}", FILES = ${JSON.stringify(files)};
self.addEventListener("install", (e) => e.waitUntil((async () => {
  const page = await fetch("./", { cache: "reload" });
  if (!page.ok || !(await page.clone().text()).includes(${JSON.stringify(entry)})) throw new Error("Die Seite passt noch nicht zu dieser Fassung.");
  const cache = await caches.open(CACHE);
  await cache.addAll(FILES);
  await cache.put("./", page);
  await self.skipWaiting();
})()));
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  for (const key of await caches.keys()) if (key.startsWith("pulswerk-") && key !== CACHE) await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener("fetch", (e) => {
  const { request } = e;
  if (request.method !== "GET" || request.cache === "reload" || new URL(request.url).origin !== location.origin) return;
  if (request.mode !== "navigate") return e.respondWith(caches.match(request, { ignoreVary: true }).then((hit) => hit ?? fetch(request)));
  e.respondWith((async () => {
    const saved = await caches.match("./", { ignoreVary: true }), live = fetch(request.url, { cache: "no-cache" });
    if (!saved) return live;
    live.catch(() => {});
    return Promise.race([live.catch(() => saved), new Promise((ok) => setTimeout(ok, 1000, saved))]);
  })());
});
`;
const offline: Plugin = {
  name: "offline",
  apply: "build",
  enforce: "post",
  generateBundle(_, bundle) {
    const files = Object.keys(bundle).filter((f) => /\.(js|css|woff2)$/.test(f)).sort(), entry = Object.values(bundle).find((f) => f.type === "chunk" && f.isEntry)!.fileName;
    this.emitFile({ type: "asset", fileName: "sw.js", source: worker([...files, "favicon.svg", "manifest.webmanifest"], entry) });
  },
};

export default defineConfig(({ mode }) => ({
  // "app" baut den Inhalt der iPhone-App, sonst entsteht die Website.
  base: mode === "app" ? "./" : "/pulswerk/",
  plugins: [react(), tailwindcss(), csp, ...(mode === "app" ? [] : [offline, ...(FIBONACCI ? [spacing] : [])])],
  build: { target: "safari16", outDir: mode === "app" ? "dist-app" : "dist" },
  // Der Mac, der die App baut, rechnet oft zehnmal langsamer. Fünf Sekunden reichen dort nicht immer.
  test: { include: ["src/**/*.test.ts"], testTimeout: 60_000 },
}));
