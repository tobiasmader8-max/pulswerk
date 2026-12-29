import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";

/** Nur im Build: Erlaubt sind nur Satellitenbilder von Esri und Anfragen an Anthropic, die erst der eingeschaltete Coach stellt. An andere Server kann die Seite nichts schicken. */
const csp: Plugin = {
  name: "csp",
  apply: "build",
  transformIndexHtml: () => [
    {
      tag: "meta",
      injectTo: "head-prepend",
      attrs: {
        "http-equiv": "Content-Security-Policy",
        content: "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: https://server.arcgisonline.com; font-src 'self'; connect-src https://api.anthropic.com; base-uri 'none'; form-action 'none'",
      },
    },
  ],
};

export default defineConfig(({ mode }) => ({
  // "app" baut den Inhalt der iPhone-App, sonst entsteht die Website.
  base: mode === "app" ? "./" : "/pulswerk/",
  plugins: [react(), tailwindcss(), csp],
  build: { target: "safari16", outDir: mode === "app" ? "dist-app" : "dist" },
  test: { include: ["src/**/*.test.ts"] },
}));
