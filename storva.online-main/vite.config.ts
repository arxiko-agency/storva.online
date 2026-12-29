// Standard TanStack Start + Vite + Nitro config so STORVA builds cleanly on Cloudflare Workers,
// Cloudflare Pages, Vercel, Render, and local Node:
// - Cloudflare Workers (default / `npm run build` / `WORKERS_CI=1`): cloudflare-module -> `.output/server/index.mjs` + `.output/public`
// - Cloudflare Pages (`CF_PAGES=1` or `npm run build:cf-pages`): cloudflare-pages -> `dist/_worker.js` + `dist` static assets
// - Vercel (`VERCEL=1`): `.vercel/output`
// - Render / Node (`RENDER=true` or `npm run build:node`): node-server -> `.output/server/index.mjs`
import { defineConfig, loadEnv } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import tsConfigPaths from "vite-tsconfig-paths";
import { nitro } from "nitro/vite";

export default defineConfig(({ mode }) => {
  // Make every variable in .env / .env.local available to server code (process.env) as well, not only VITE_* ones.
  // Variables already set in the shell win over the files.
  const fileEnv = loadEnv(mode, process.cwd(), "");
  for (const [key, value] of Object.entries(fileEnv)) {
    if (process.env[key] === undefined) process.env[key] = value;
  }

  const nitroPreset =
    process.env['NITRO_PRESET'] ??
    (process.env['VERCEL']
      ? "vercel"
      : process.env['CF_PAGES']
        ? "cloudflare-pages"
        : process.env['RENDER']
          ? "node-server"
          : "cloudflare-module");

  return {
    // open: true opens http://localhost:8080 in your normal default browser when `npm run dev` starts.
    server: { host: true, port: 8080, open: true },
    resolve: { dedupe: ["react", "react-dom", "@tanstack/react-router", "@tanstack/react-query"] },
    plugins: [
      tsConfigPaths(),
      // Keep the project's own SSR error wrapper (src/server.ts) as the server entry.
      tanstackStart({ server: { entry: "server" } }),
      nitro({
        preset: nitroPreset,
        compatibilityDate: "2026-12-04",
        cloudflare: {
          deployConfig: true,
          nodeCompat: true,
        },
      }),
      viteReact(),
      tailwindcss(),
    ],
  };
});
