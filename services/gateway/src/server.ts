import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { Keypair, nativeToScVal, scValToNative, StrKey } from "@stellar/stellar-sdk";
import { keypairAuthSigner, parseCardId, parseGhs, prepareSponsoredCall, signSponsoredCall } from "@kwanpass/clients";
import { z } from "zod";
import { verifyCardProof } from "./cards.js";
import type { Submitter } from "./channels.js";
import { checkHostFunction, type RelayPolicy, type WasmLookup } from "./policy.js";
import { discoverAnchor, getSep24Transaction, sep10Token, startInteractiveDeposit, type AnchorInfo } from "./sep24.js";

export interface GatewayDeps {
  rpcUrl: string;
  networkPassphrase: string;
  simSource: string;
  fareEngine: string;
  policy: RelayPolicy;
  wasmOf: WasmLookup;
  submitter: Submitter;
  allowedOrigins: string[];
  /** admin key: only used to sign bind_card after a card possession proof */
  adminSecret?: string;
  cardProofSecret?: string;
  /** pool key: SEP-10 wallet identity for top-ups */
  poolSecret?: string;
  anchorHomeDomain?: string;
  kghs: { code: string; issuer: string };
  relayPerMinute?: number;
  log?: (event: string, data: Record<string, unknown>) => void;
}

class HttpError extends Error {
  constructor(public status: number, message: string, public code = "BAD_REQUEST") {
    super(message);
  }
}

const bindSchema = z.object({
  card: z.union([z.string(), z.number()]),
  owner: z.string().refine((v) => StrKey.isValidContract(v) || StrKey.isValidEd25519PublicKey(v), "owner must be a C… or G… address"),
  proof: z.string().regex(/^[0-9a-f]{32}$/, "proof must be 32 hex characters"),
});

const topupSchema = z.object({
  card: z.union([z.string(), z.number()]),
  amount: z.string().regex(/^\d+(?:\.\d{1,2})?$/, "Enter an amount like 10.00"),
});

async function readJson(req: IncomingMessage, limit = 64 * 1024): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > limit) throw new HttpError(413, "Body too large.");
    chunks.push(chunk as Buffer);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
  } catch {
    throw new HttpError(400, "Body must be JSON.");
  }
}

function send(res: ServerResponse, status: number, body: unknown, origin?: string): void {
  const headers: Record<string, string> = { "content-type": "application/json", "cache-control": "no-store" };
  if (origin) {
    headers["access-control-allow-origin"] = origin;
    headers["vary"] = "origin";
  }
  res.writeHead(status, headers);
  res.end(JSON.stringify(body, (_k, v) => (typeof v === "bigint" ? v.toString() : v)));
}

export function createGateway(deps: GatewayDeps): Server {
  const log = deps.log ?? ((event, data) => console.log(JSON.stringify({ event, ...data })));
  const perMinute = deps.relayPerMinute ?? 30;
  const hits = new Map<string, number[]>();
  const origins = new Set(deps.allowedOrigins);
  let anchorCache: { info: AnchorInfo; token: string; at: number } | null = null;

  function limited(ip: string): boolean {
    const now = Date.now();
    const list = (hits.get(ip) ?? []).filter((t) => now - t < 60_000);
    list.push(now);
    hits.set(ip, list);
    return list.length > perMinute;
  }

  async function anchorSession(): Promise<{ info: AnchorInfo; token: string }> {
    if (!deps.anchorHomeDomain || !deps.poolSecret) throw new HttpError(503, "SEP-24 top-ups are not configured.", "NOT_CONFIGURED");
    if (anchorCache && Date.now() - anchorCache.at < 10 * 60_000) return anchorCache;
    const info = await discoverAnchor(deps.anchorHomeDomain);
    const token = await sep10Token(info, Keypair.fromSecret(deps.poolSecret));
    anchorCache = { info, token, at: Date.now() };
    return anchorCache;
  }

  async function route(req: IncomingMessage, url: URL): Promise<[number, unknown]> {
    const ip = (req.headers["x-forwarded-for"]?.toString().split(",")[0] ?? req.socket.remoteAddress ?? "?").trim();

    if (req.method === "GET" && url.pathname === "/api/health") {
      return [200, { ok: true, relay: true, bind: Boolean(deps.adminSecret && deps.cardProofSecret), sep24: Boolean(deps.anchorHomeDomain && deps.poolSecret), simSource: deps.simSource }];
    }

    // Fee-sponsored relay. Same request/response shape as the Smart Account Kit relayer proxy.
    if (req.method === "POST" && url.pathname === "/api/relay") {
      if (limited(ip)) throw new HttpError(429, "Too many requests.", "RATE_LIMITED");
      const body = (await readJson(req)) as { func?: string; auth?: string[]; xdr?: string };
      if (body.xdr) throw new HttpError(400, "Signed-envelope fee bumps are not sponsored; send {func, auth}.", "UNSUPPORTED");
      const decision = await checkHostFunction(deps.policy, body.func ?? "", body.auth ?? [], deps.wasmOf);
      if (!decision.ok) throw new HttpError(403, decision.reason, "NOT_SPONSORED");
      const result = await deps.submitter.submit(body.func!, body.auth ?? []);
      log("relay_submit", { kind: decision.kind, target: "contract" in decision ? decision.contract : decision.wasmHash, fn: "fn" in decision ? decision.fn : "deploy", hash: result.hash, status: result.status });
      return [200, { success: true, data: result }];
    }

    // Card binding: rider proves possession of the physical card (proof on the NFC tag / QR),
    // the back office signs bind_card(admin, card, owner) and the relay pays the fee.
    if (req.method === "POST" && url.pathname === "/api/cards/bind") {
      if (limited(ip)) throw new HttpError(429, "Too many requests.", "RATE_LIMITED");
      if (!deps.adminSecret || !deps.cardProofSecret) throw new HttpError(503, "Card binding is not configured.", "NOT_CONFIGURED");
      const input = bindSchema.parse(await readJson(req));
      const card = parseCardId(String(input.card));
      if (!verifyCardProof(deps.cardProofSecret, card, input.proof)) throw new HttpError(403, "That card proof is not valid.", "BAD_PROOF");
      const admin = Keypair.fromSecret(deps.adminSecret);
      const call = await prepareSponsoredCall({
        rpcUrl: deps.rpcUrl,
        networkPassphrase: deps.networkPassphrase,
        simSource: deps.simSource,
        contractId: deps.fareEngine,
        method: "bind_card",
        args: [nativeToScVal(admin.publicKey(), { type: "address" }), nativeToScVal(card, { type: "u64" }), nativeToScVal(input.owner, { type: "address" })],
      });
      const auth = await signSponsoredCall(call, { [admin.publicKey()]: keypairAuthSigner(deps.adminSecret, deps.networkPassphrase) });
      const result = await deps.submitter.submit(call.func, auth);
      log("card_bound", { card: card.toString(), owner: input.owner, hash: result.hash });
      return [200, { success: true, data: { ...result, card: card.toString(), owner: input.owner } }];
    }

    if (req.method === "GET" && url.pathname === "/api/cards/owner") {
      const card = parseCardId(url.searchParams.get("card") ?? "");
      const call = await prepareSponsoredCall({
        rpcUrl: deps.rpcUrl,
        networkPassphrase: deps.networkPassphrase,
        simSource: deps.simSource,
        contractId: deps.fareEngine,
        method: "owner_of",
        args: [nativeToScVal(card, { type: "u64" })],
      });
      return [200, { card: card.toString(), owner: call.retval ? scValToNative(call.retval) ?? null : null }];
    }

    // SEP-24 top-up: the pool authenticates (SEP-10) with the anchor and opens an
    // interactive deposit with memo = card. The anchor's KGHS payment is credited by the watcher.
    if (req.method === "POST" && url.pathname === "/api/topups/sep24") {
      if (limited(ip)) throw new HttpError(429, "Too many requests.", "RATE_LIMITED");
      const input = topupSchema.parse(await readJson(req));
      const card = parseCardId(String(input.card));
      parseGhs(input.amount);
      const { info, token } = await anchorSession();
      const start = await startInteractiveDeposit(info, token, {
        assetCode: deps.kghs.code,
        assetIssuer: deps.kghs.issuer,
        account: Keypair.fromSecret(deps.poolSecret!).publicKey(),
        amount: input.amount,
        memo: card.toString(),
        memoType: "id",
      });
      log("sep24_started", { card: card.toString(), id: start.id });
      return [200, { success: true, data: start }];
    }

    const m = /^\/api\/topups\/sep24\/([0-9a-f-]{8,64})$/.exec(url.pathname);
    if (req.method === "GET" && m) {
      const { info, token } = await anchorSession();
      const tx = await getSep24Transaction(info, token, m[1]);
      return [200, { success: true, data: tx }];
    }

    throw new HttpError(404, "Not found.", "NOT_FOUND");
  }

  return createServer(async (req, res) => {
    const origin = req.headers.origin && origins.has(req.headers.origin) ? req.headers.origin : undefined;
    if (req.method === "OPTIONS") {
      res.writeHead(204, {
        ...(origin ? { "access-control-allow-origin": origin, vary: "origin" } : {}),
        "access-control-allow-methods": "GET,POST,OPTIONS",
        "access-control-allow-headers": "content-type,x-client-name,x-client-version",
        "access-control-max-age": "600",
      });
      res.end();
      return;
    }
    try {
      const url = new URL(req.url ?? "/", "http://gateway.local");
      const [status, body] = await route(req, url);
      send(res, status, body, origin);
    } catch (e) {
      if (e instanceof HttpError) return send(res, e.status, { success: false, error: e.code, message: e.message }, origin);
      if (e instanceof z.ZodError) return send(res, 400, { success: false, error: "BAD_REQUEST", message: e.issues[0]?.message ?? "Bad request." }, origin);
      const message = e instanceof Error ? e.message : String(e);
      log("gateway_error", { message: message.replace(/S[A-Z2-7]{55}/g, "S***") });
      send(res, 502, { success: false, error: "UPSTREAM", message: message.slice(0, 300) }, origin);
    }
  });
}
