import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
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
    include: ["src/**/*.test.ts", "server/**/*.test.ts"],
  },
});
