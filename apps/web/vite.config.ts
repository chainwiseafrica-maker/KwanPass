import { copyFileSync } from "node:fs";
import path from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vitest/config";

function spaFallback(): Plugin {
  let indexFile = "";
  return {
    name: "github-pages-spa-fallback",
    apply: "build",
    configResolved(config) {
      indexFile = path.resolve(config.root, config.build.outDir, "index.html");
    },
    closeBundle() {
      copyFileSync(indexFile, path.join(path.dirname(indexFile), "404.html"));
    },
  };
}

export default defineConfig({
  base: process.env.VITE_BASE || "/",
  plugins: [react(), spaFallback()],
  server: {
    proxy: {
      "/api/demo": "http://127.0.0.1:8787",
      "/api/topup": "http://127.0.0.1:8787",
      "/api/cashout": "http://127.0.0.1:8787",
      "/sandbox": "http://127.0.0.1:8788",
      "/api": "http://127.0.0.1:8788",
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts", "src/**/*.test.tsx", "server/**/*.test.ts"],
  },
});
