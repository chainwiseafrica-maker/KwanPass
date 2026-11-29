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
  build: {
    rollupOptions: {
      output: {
        // Long-lived vendor chunks cache across deploys and keep the Stellar SDK off pages that never read the ledger.
        manualChunks(id: string) {
          // Vite's dynamic-import helper is used by the entry. Without this it lands in the SDK chunk and drags it onto every page.
          if (id.includes("vite/preload-helper") || id.includes("vite/modulepreload-polyfill")) return "react-vendor";
          if (!id.includes("node_modules")) return undefined;
          if (id.includes("@stellar/stellar-sdk") || id.includes("stellar-base") || id.includes("/@stellar/")) return "stellar-sdk";
          if (id.includes("@creit.tech") || id.includes("@reown") || id.includes("@walletconnect") || id.includes("@ledgerhq") || id.includes("@trezor")) return undefined;
          if (/node_modules\/(react|react-dom|react-router|react-router-dom|scheduler)\//.test(id)) return "react-vendor";
          return undefined;
        },
      },
    },
  },
  server: {
    proxy: {
      "/api": {
        target: process.env.VITE_GATEWAY_ORIGIN || "https://kwanpass-gateway-qns7.onrender.com",
        changeOrigin: true,
        secure: true,
      },
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
  },
});
