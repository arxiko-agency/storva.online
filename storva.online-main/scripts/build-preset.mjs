import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const preset = process.argv[2] || "cloudflare-module";
const res = spawnSync(process.execPath, ["./node_modules/vite/bin/vite.js", "build"], {
  stdio: "inherit",
  env: { ...process.env, NITRO_PRESET: preset },
});

if ((res.status ?? 1) === 0 && preset === "cloudflare-pages") {
  const pagesWrangler = resolve("dist/_worker.js/wrangler.json");
  if (existsSync(pagesWrangler)) {
    const cfg = JSON.parse(readFileSync(pagesWrangler, "utf8"));
    delete cfg.main;
    delete cfg.assets;
    writeFileSync(pagesWrangler, JSON.stringify(cfg, null, 2));
  }
}

process.exit(res.status ?? 1);
