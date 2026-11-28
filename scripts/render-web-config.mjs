// Render build step: write apps/web/public/kwanpass.render.json from the staging
// config, pointing the gateway at the Render gateway (GATEWAY_HOST, bare hostname).
import { readFileSync, writeFileSync } from "node:fs";
const host = (process.env.GATEWAY_HOST ?? "").replace(/^https?:\/\//, "").replace(/\/$/, "");
if (!host) throw new Error("GATEWAY_HOST is not set");
const cfg = JSON.parse(readFileSync("apps/web/public/kwanpass.staging.json", "utf8"));
cfg.gateway = { ...cfg.gateway, url: `https://${host}` };
writeFileSync("apps/web/public/kwanpass.render.json", JSON.stringify(cfg, null, 2) + "\n");
console.log(`kwanpass.render.json -> gateway https://${host}`);
