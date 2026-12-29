import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";

/** Nur im Build: Außer Satellitenbildern darf die Seite nichts von anderen Servern laden. So können Schlüssel und Messwerte sie nicht verlassen. */
const csp: Plugin = {
  name: "csp",
  apply: "build",
  transformIndexHtml: () => [
    {
      tag: "meta",
      injectTo: "head-prepend",
      attrs: {
        "http-equiv": "Content-Security-Policy",
        content: "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: https://server.arcgisonline.com; font-src 'self'; connect-src 'none'; base-uri 'none'; form-action 'none'",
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
