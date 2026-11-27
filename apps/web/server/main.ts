import { createServer, type IncomingMessage } from "node:http";
import { TESTNET_PASSPHRASE, defaultNetwork } from "@kwanpass/clients";
import { handleDemoApi } from "./demo-api.js";
import { clientAddress, createLimiter, demoEnabled, demoMaxTopUp, originAllowed } from "./demo-guard.js";

const port = Number(process.env.PORT || process.env.DEMO_API_PORT || 8787);
const host = process.env.HOST || "127.0.0.1";
const defaultOrigins = ["http://127.0.0.1:5173", "http://localhost:5173", "http://127.0.0.1:4173"];
const allowedOrigins = (process.env.APP_ORIGINS ?? defaultOrigins.join(","))
  .split(",")
  .map((item) => item.trim().replace(/\/$/, ""))
  .filter((item) => item.length > 0);

if (demoEnabled()) {
  demoMaxTopUp();
  if (defaultNetwork.networkPassphrase !== TESTNET_PASSPHRASE || !defaultNetwork.rpcUrl.includes("testnet")) {
    console.error("Demo mode only runs on Stellar Testnet.");
    process.exit(1);
  }
}

const postLimit = demoEnabled() ? Number(process.env.DEMO_RATE_LIMIT_PER_MINUTE || 30) : 0;
const allowPost = createLimiter(postLimit);

const securityHeaders = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy": "geolocation=(), microphone=(), camera=()",
  "x-frame-options": "DENY",
  "content-security-policy": "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
};

function corsHeaders(req: IncomingMessage): Record<string, string> {
  const origin = originAllowed(header(req, "origin"), allowedOrigins);
  if (!origin) return {};
  return {
    "access-control-allow-origin": origin,
    vary: "Origin",
    "access-control-allow-methods": "GET, POST, OPTIONS",
    "access-control-allow-headers": "content-type, x-admin-token, idempotency-key",
    "access-control-max-age": "600",
  };
}

function header(req: IncomingMessage, name: string): string | undefined {
  const value = req.headers[name];
  return Array.isArray(value) ? value[0] : value;
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://127.0.0.1");
  const method = req.method ?? "GET";
  const extra = corsHeaders(req);
  if (method === "OPTIONS") {
    res.writeHead(204, { ...securityHeaders, ...extra });
    res.end();
    return;
  }
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buf = Buffer.from(chunk);
    size += buf.length;
    if (size > 16_384) {
      res.writeHead(413, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...securityHeaders, ...extra });
      res.end(JSON.stringify({ error: "Request is too large." }));
      return;
    }
    chunks.push(buf);
  }
  if (method === "POST" && !allowPost(clientAddress(header(req, "x-forwarded-for"), req.socket.remoteAddress))) {
    res.writeHead(429, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...securityHeaders, ...extra });
    res.end(JSON.stringify({ error: "Too many requests. Wait a minute and try again." }));
    return;
  }
  const result = await handleDemoApi(
    method,
    url.pathname,
    Buffer.concat(chunks).toString("utf8"),
    header(req, "x-admin-token"),
    header(req, "idempotency-key") || header(req, "x-idempotency-key"),
  );
  res.writeHead(result.status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    ...securityHeaders,
    ...extra,
  });
  res.end(JSON.stringify(result.body));
});

server.listen(port, host, () => {
  console.log(`demo api http://${host}:${port}`);
});
