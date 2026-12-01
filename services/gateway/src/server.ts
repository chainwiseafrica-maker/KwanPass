import { createHash, timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { Keypair, nativeToScVal, scValToNative, StrKey, type xdr } from "@stellar/stellar-sdk";
import { KycDirectory, keypairAuthSigner, parseCardId, parseGhs, parseCustomerBody, prepareSponsoredCall, reviewTopUp, sep12Get, signSponsoredCall, type CustomerInput, type KycRole } from "@kwanpass/clients";
import { z } from "zod";
import { IssuedCards, MAX_CARDS_PER_WALLET, randomVirtualCard, verifyCardProof, type CardsRemotePersist, type FreezeBy } from "./cards.js";
import { topUpRefArgs } from "./watcher.js";
import type { Submitter } from "./channels.js";
import type { AccountBootstrap } from "./accounts.js";
import { checkHostFunction, type RelayPolicy, type WasmLookup } from "./policy.js";
import { discoverAnchor, getSep24Transaction, sep10Token, startInteractiveDeposit, type AnchorInfo } from "./sep24.js";
import { moneyParty, reviewRelay } from "./kyc-gate.js";

import type { CreditReceipt } from "./watcher.js";

export interface GatewayDeps {
  creditReceipt?: (paymentHash: string) => CreditReceipt | null;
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
  /**
   * Reverse-proxy hops in front of this process that append to X-Forwarded-For (Render = 2: Cloudflare edge + the client it saw).
   * The client IP is the entry that many places from the RIGHT, so a client cannot choose its own key
   * by sending its own header. 0 = ignore X-Forwarded-For and use the socket address.
   */
  trustProxyHops?: number;
  /** Sponsored smart-account deploys per IP per day. */
  deployPerDay?: number;
  /** Where issued virtual cards are remembered (one per wallet). */
  issuedCardsPath?: string;
  /** Optional durable store (Postgres) so multi-card / replace survive redeploys. */
  issuedCardsRemote?: CardsRemotePersist;
  /** Virtual cards per IP per hour. */
  issuePerHour?: number;
  /**
   * Invite code that lets a passkey wallet take the scoped on-chain ops role
   * (FareEngine.set_ops). Unset = only scripts/grant-ops-role.sh on the box can grant it.
   */
  opsInviteCode?: string;
  /**
   * Public validator self-enrolment. Off unless an admin sets this explicitly.
   * A configured operator and funder are not enough: `enrolmentOpen` stays false
   * and POST /api/validators/enrol returns 503.
   */
  enrolmentEnabled?: boolean;
  /**
   * Operator the admin key registers a phone for, when enrolment is enabled.
   * `accounts` creates the phone's ledger account.
   */
  demoOperator?: string;
  accounts?: AccountBootstrap;
  /** Test hook: replaces the on-chain FareEngine.validator read. */
  readValidator?: (address: string) => Promise<{ operator: string; active: boolean } | null>;
  /** Enrolments per IP per hour. */
  enrolPerHour?: number;
  /** Enrolments per day across everyone. */
  enrolPerDay?: number;
  /** Test hook: pick the next virtual card id. */
  nextCard?: () => bigint;
  /** Test hook / override: whether FareEngine.card_blocked is true for this card. */
  cardBlocked?: (card: bigint) => Promise<boolean>;
  /**
   * Testnet demo: allow POST /api/ops/demo-grant without an invite code.
   * Off unless explicitly enabled. Never expose as an unauthenticated public button without this flag.
   */
  enableDemoOps?: boolean;
  /** Required body.passphrase for demo-grant when set (B2-4). Never returned from the API. */
  demoOpsPassphrase?: string;
  /** Public admin G… address for /api/ops/admin-gate (derived from adminSecret when unset). */
  adminPublic?: string;
  log?: (event: string, data: Record<string, unknown>) => void;
  /** Test-mode KYC. Defaults to a memory store for this process. */
  kyc?: KycDirectory;
  /** Forwards an accepted check to the anchor business server. Failures are logged, not fatal. */
  kycSync?: (input: CustomerInput) => Promise<void>;
  /** True when KYC (and issued cards) persist in Postgres. Surfaces as health.kyc. */
  kycDurable?: boolean;
}

class HttpError extends Error {
  constructor(public status: number, message: string, public code = "BAD_REQUEST", public extra: Record<string, unknown> = {}) {
    super(message);
  }
}

const bindSchema = z.object({
  card: z.union([z.string(), z.number()]),
  owner: z.string().refine((v) => StrKey.isValidContract(v) || StrKey.isValidEd25519PublicKey(v), "owner must be a C… or G… address"),
  proof: z.string().regex(/^[0-9a-f]{32}$/, "proof must be 32 hex characters"),
});

const issueSchema = z.object({
  owner: z.string().refine((v) => StrKey.isValidContract(v), "owner must be a passkey wallet (C… address)"),
});

const enrolSchema = z.object({
  owner: z.string().refine((v) => StrKey.isValidContract(v), "owner must be a passkey wallet (C… address)"),
  code: z.string().min(1).max(128),
});

const validatorAddressSchema = z.object({
  address: z.string().refine((v) => StrKey.isValidEd25519PublicKey(v), "address must be a G… account"),
});

const topupSchema = z.object({
  card: z.union([z.string(), z.number()]),
  amount: z.string().regex(/^\d+(?:\.\d{1,2})?$/, "Enter an amount like 10.00"),
});

async function readRaw(req: IncomingMessage, limit = 8 * 1024): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > limit) throw new HttpError(413, "Body too large.");
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks);
}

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

const UPSTREAM_FIXED = "Upstream request failed.";
const UPSTREAM_TOKEN = /Error\((Contract|Auth|Context), [#A-Za-z0-9]+\)/;
const TAP_UNCONFIRMED = "Tap could not be confirmed. Check the receipt or try again.";

/** Fixed 502 text, or only the first whitelisted host token from the upstream message. */
export function publicUpstreamMessage(raw: string): string {
  // Auth ExistingValue is a retry/auth footprint clash — never print the raw host token to a cashier.
  if (/Error\(Auth,\s*ExistingValue\)/.test(raw)) return TAP_UNCONFIRMED;
  return raw.match(UPSTREAM_TOKEN)?.[0] ?? UPSTREAM_FIXED;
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

/**
 * Client IP for rate limiting. Equivalent of Express `trust proxy = hops`: proxies append the address
 * they saw, so the left-most entries are client-controlled and only the last `hops` entries can be trusted.
 */
export function clientIp(req: Pick<IncomingMessage, "headers" | "socket">, hops = 2): string {
  const socketIp = req.socket.remoteAddress ?? "?";
  if (hops <= 0) return socketIp;
  const raw = req.headers["x-forwarded-for"];
  const list = (Array.isArray(raw) ? raw.join(",") : raw ?? "")
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);
  if (list.length < hops) return socketIp;
  return list[list.length - hops];
}

export function createGateway(deps: GatewayDeps): Server {
  const log = deps.log ?? ((event, data) => console.log(JSON.stringify({ event, ...data })));
  const kyc = deps.kyc ?? new KycDirectory();
  const perMinute = deps.relayPerMinute ?? 30;
  const hits = new Map<string, number[]>();
  const origins = new Set(deps.allowedOrigins);
  const issued = new IssuedCards(deps.issuedCardsPath, deps.issuedCardsRemote);
  const issueHits = new Map<string, number[]>();
  const deployHits = new Map<string, number[]>();
  function deployLimited(ip: string): boolean {
    const now = Date.now();
    const list = (deployHits.get(ip) ?? []).filter((t) => now - t < 86_400_000);
    if (list.length >= (deps.deployPerDay ?? 25)) return true;
    list.push(now);
    deployHits.set(ip, list);
    return false;
  }
  function issueLimited(ip: string, max = deps.issuePerHour ?? 10): boolean {
    const now = Date.now();
    const list = (issueHits.get(ip) ?? []).filter((t) => now - t < 3_600_000);
    if (list.length >= max) return true;
    list.push(now);
    issueHits.set(ip, list);
    return false;
  }

  /** B4-2: issue/replace only, keyed by wallet (not IP). Freeze/unfreeze do not count. */
  function cardChangeLimited(owner: string): { blocked: boolean; retryAfterMs: number } {
    const max = Math.max(10, deps.issuePerHour ?? 10);
    const key = `wallet:${owner}`;
    const now = Date.now();
    const list = (issueHits.get(key) ?? []).filter((t) => now - t < 3_600_000);
    if (list.length >= max) {
      const oldest = Math.min(...list);
      return { blocked: true, retryAfterMs: Math.max(60_000, 3_600_000 - (now - oldest)) };
    }
    list.push(now);
    issueHits.set(key, list);
    return { blocked: false, retryAfterMs: 0 };
  }

  function retryInWords(ms: number): string {
    const mins = Math.max(1, Math.ceil(ms / 60_000));
    if (mins >= 55) return "about an hour";
    if (mins === 1) return "about a minute";
    return `about ${mins} minutes`;
  }

  const enrolDay: number[] = [];
  function enrolDayLimited(): boolean {
    const now = Date.now();
    while (enrolDay.length && now - enrolDay[0] > 86_400_000) enrolDay.shift();
    if (enrolDay.length >= (deps.enrolPerDay ?? 200)) return true;
    enrolDay.push(now);
    return false;
  }

  /** The device's on-chain registration, or null when FareEngine has never heard of it. */
  async function readValidator(address: string): Promise<{ operator: string; active: boolean } | null> {
    if (deps.readValidator) return deps.readValidator(address);
    try {
      const v = (await readFare("validator", [nativeToScVal(address, { type: "address" })])) as { operator?: string; active?: boolean } | null;
      return v ? { operator: String(v.operator), active: Boolean(v.active) } : null;
    } catch (e) {
      if (/#9\b|NotRegistered/.test(e instanceof Error ? e.message : String(e))) return null;
      throw e;
    }
  }

  async function readFare(method: string, args: xdr.ScVal[]): Promise<unknown> {
    const call = await prepareSponsoredCall({
      rpcUrl: deps.rpcUrl,
      networkPassphrase: deps.networkPassphrase,
      simSource: deps.simSource,
      contractId: deps.fareEngine,
      method,
      args,
    });
    return call.retval ? scValToNative(call.retval) : null;
  }

  /** bind_card(admin, card, owner), signed by the back-office key, fee paid by the relay. */
  async function bindTo(card: bigint, owner: string) {
    const admin = Keypair.fromSecret(deps.adminSecret!);
    const call = await prepareSponsoredCall({
      rpcUrl: deps.rpcUrl,
      networkPassphrase: deps.networkPassphrase,
      simSource: deps.simSource,
      contractId: deps.fareEngine,
      method: "bind_card",
      args: [nativeToScVal(admin.publicKey(), { type: "address" }), nativeToScVal(card, { type: "u64" }), nativeToScVal(owner, { type: "address" })],
    });
    const auth = await signSponsoredCall(call, { [admin.publicKey()]: keypairAuthSigner(deps.adminSecret!, deps.networkPassphrase) });
    return deps.submitter.submit(call.func, auth);
  }

  async function adminCall(method: string, args: xdr.ScVal[]) {
    const admin = Keypair.fromSecret(deps.adminSecret!);
    const call = await prepareSponsoredCall({
      rpcUrl: deps.rpcUrl,
      networkPassphrase: deps.networkPassphrase,
      simSource: deps.simSource,
      contractId: deps.fareEngine,
      method,
      args,
    });
    const auth = await signSponsoredCall(call, { [admin.publicKey()]: keypairAuthSigner(deps.adminSecret!, deps.networkPassphrase) });
    return deps.submitter.submit(call.func, auth);
  }

  async function pickFreeCard(): Promise<bigint> {
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const candidate = deps.nextCard ? deps.nextCard() : randomVirtualCard();
      const [owner, balance] = await Promise.all([
        readFare("owner_of", [nativeToScVal(candidate, { type: "u64" })]),
        readFare("balance", [nativeToScVal(candidate, { type: "u64" })]),
      ]);
      if (owner === null && BigInt((balance as bigint | number | null) ?? 0) === 0n) return candidate;
    }
    throw new HttpError(503, "No free card number right now. Try again.", "NO_CARD");
  }

  /** Move KGHS from the pool onto a card (same path as the SEP-24 watcher). */
  async function creditFromPool(card: bigint, amount: bigint, refSeed: string) {
    if (!deps.poolSecret) throw new HttpError(503, "Pool credit is not configured.", "NOT_CONFIGURED");
    if (amount <= 0n) return null;
    const pool = Keypair.fromSecret(deps.poolSecret);
    const ref = createHash("sha256").update(refSeed).digest();
    const call = await prepareSponsoredCall({
      rpcUrl: deps.rpcUrl,
      networkPassphrase: deps.networkPassphrase,
      simSource: deps.simSource,
      contractId: deps.fareEngine,
      method: "top_up_ref",
      args: topUpRefArgs(pool.publicKey(), { id: refSeed, card, amount, txHash: "", from: pool.publicKey() }, ref),
    });
    const auth = await signSponsoredCall(call, { [pool.publicKey()]: keypairAuthSigner(deps.poolSecret, deps.networkPassphrase) });
    return deps.submitter.submit(call.func, auth);
  }

  let anchorCache: { info: AnchorInfo; token: string; at: number } | null = null;

  function limited(ip: string): boolean {
    const now = Date.now();
    const list = (hits.get(ip) ?? []).filter((t) => now - t < 60_000);
    list.push(now);
    hits.set(ip, list);
    if (list.length === perMinute + 1) log("rate_limited", { ip });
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
    const ip = clientIp(req, deps.trustProxyHops ?? 2);

    if (req.method === "GET" && url.pathname === "/api/health") {
      return [200, {
        ok: true,
        relay: true,
        bind: Boolean(deps.adminSecret && deps.cardProofSecret),
        issue: Boolean(deps.adminSecret && deps.cardProofSecret),
        opsEnrol: Boolean(deps.adminSecret && deps.opsInviteCode),
        demoOps: Boolean(deps.enableDemoOps && deps.adminSecret),
        sep24: Boolean(deps.anchorHomeDomain && deps.poolSecret),
        kyc: Boolean(deps.kycDurable),
        simSource: deps.simSource,
      }];
    }

    // Fee-sponsored relay. Same request/response shape as the Smart Account Kit relayer proxy.
    if (req.method === "POST" && url.pathname === "/api/relay") {
      if (limited(ip)) throw new HttpError(429, "Too many requests.", "RATE_LIMITED");
      const body = (await readJson(req)) as { func?: string; auth?: string[]; xdr?: string };
      if (body.xdr) throw new HttpError(400, "Signed-envelope fee bumps are not sponsored; send {func, auth}.", "UNSUPPORTED");
      const decision = await checkHostFunction(deps.policy, body.func ?? "", body.auth ?? [], deps.wasmOf);
      if (!decision.ok) throw new HttpError(403, decision.reason, "NOT_SPONSORED");
      const party = moneyParty(body.func ?? "");
      if (party) {
        const role: KycRole = party.fn === "owner_withdraw" ? "rider" : "driver";
        const person = kyc.find({ account: party.account, role });
        const review = reviewRelay(party.fn, party.account, party.amountGhs, person);
        if (!review.ok) throw new HttpError(403, review.message, review.code, { status: review.status, kyc_status: review.kycStatus, upgrade: review.upgrade || undefined });
        if (person && party.amountGhs && (party.fn === "owner_withdraw" || party.fn === "withdraw_amount")) kyc.noteCashOut(person.id, party.amountGhs);
      }
      if (decision.kind === "deploy" && deployLimited(ip)) throw new HttpError(429, "Too many new wallets from this network today.", "RATE_LIMITED");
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
      const result = await bindTo(card, input.owner);
      log("card_bound", { card: card.toString(), owner: input.owner, hash: result.hash });
      return [200, { success: true, data: { ...result, card: card.toString(), owner: input.owner } }];
    }

    // Virtual Testnet card for a new rider with no physical card yet. Only for a
    // deployed passkey smart account (approved wasm), up to MAX_CARDS_PER_WALLET per
    // wallet, rate limited per IP. The card is bound on-chain to that wallet.
    if (req.method === "POST" && url.pathname === "/api/cards/issue") {
      if (!deps.adminSecret || !deps.cardProofSecret) throw new HttpError(503, "Card issuing is not configured.", "NOT_CONFIGURED");
      const input = issueSchema.extend({ forceNew: z.boolean().optional() }).parse(await readJson(req));
      const wasm = await deps.wasmOf(input.owner);
      if (!wasm || !deps.policy.smartAccountWasmHashes.has(wasm)) throw new HttpError(403, "Cards are issued only to KwanPass passkey wallets.", "NOT_A_WALLET");
      const owned = issued.list(input.owner);
      if (!input.forceNew && owned.length > 0) {
        const primary = owned[owned.length - 1]!;
        const owner = await readFare("owner_of", [nativeToScVal(primary, { type: "u64" })]);
        if (owner === input.owner) {
          return [200, { success: true, data: { card: primary.toString(), owner: input.owner, reused: true, cards: owned.map(String) } }];
        }
      }
      if (owned.length >= MAX_CARDS_PER_WALLET) {
        throw new HttpError(409, `This wallet already has ${MAX_CARDS_PER_WALLET} cards. Report one lost to replace it.`, "CARD_LIMIT");
      }
      const change = cardChangeLimited(input.owner);
      if (change.blocked) {
        throw new HttpError(
          429,
          `Too many card changes for this wallet. Try again in ${retryInWords(change.retryAfterMs)}.`,
          "RATE_LIMITED",
          { retry_after_ms: change.retryAfterMs },
        );
      }
      const card = await pickFreeCard();
      const result = await bindTo(card, input.owner);
      issued.set(input.owner, card);
      log("card_issued", { card: card.toString(), owner: input.owner, hash: result.hash });
      return [200, { success: true, data: { ...result, card: card.toString(), owner: input.owner, cards: issued.list(input.owner).map(String) } }];
    }

    if (req.method === "GET" && url.pathname === "/api/cards/list") {
      const owner = (url.searchParams.get("owner") ?? "").trim();
      if (!StrKey.isValidContract(owner)) throw new HttpError(400, "owner must be a passkey wallet (C… address)", "BAD_OWNER");
      const seed = (url.searchParams.get("card") ?? "").trim();
      if (seed) {
        try {
          const card = parseCardId(seed);
          const onChain = await readFare("owner_of", [nativeToScVal(card, { type: "u64" })]);
          if (onChain === owner && !issued.list(owner).map(String).includes(card.toString())) {
            issued.set(owner, card);
          }
        } catch {
          // Ignore a bad seed; list what we already know.
        }
      }
      const cards = issued.list(owner).map((card) => {
        const audit = issued.auditFor(card);
        return {
          card: card.toString(),
          status: audit?.status ?? "active",
          replaced_by: audit?.replaced_by ?? null,
          frozen_by: audit?.frozen_by ?? null,
          reason: audit?.reason ?? null,
          at: audit?.at ?? null,
        };
      }).sort((a, b) => {
        const atA = a.at ? Date.parse(a.at) : 0;
        const atB = b.at ? Date.parse(b.at) : 0;
        if (atA !== atB) return atB - atA;
        return b.card.localeCompare(a.card);
      });
      return [200, { success: true, data: { owner, cards } }];
    }

    // B2-6: record who froze the card so owner unfreeze stays scoped.
    if (req.method === "POST" && url.pathname === "/api/cards/note-freeze") {
      const input = z.object({
        owner: z.string().refine((v) => StrKey.isValidContract(v), "owner must be a passkey wallet (C… address)"),
        card: z.union([z.string(), z.number()]),
        by: z.enum(["owner", "ops"]),
        reason: z.string().max(200).optional(),
      }).parse(await readJson(req));
      const card = parseCardId(String(input.card));
      const onChain = await readFare("owner_of", [nativeToScVal(card, { type: "u64" })]);
      if (onChain !== input.owner && input.by === "owner") throw new HttpError(403, "That card is not linked to this wallet.", "NOT_OWNER");
      const row = issued.noteFreeze(card, input.owner, input.by as FreezeBy, input.reason);
      return [200, { success: true, data: row }];
    }

    // B2-6: owner may unfreeze only a card they froze themselves (gateway audit + admin unblock).
    if (req.method === "POST" && url.pathname === "/api/cards/owner-unfreeze") {
      if (!deps.adminSecret) throw new HttpError(503, "Card unfreeze is not configured.", "NOT_CONFIGURED");
      const input = z.object({
        owner: z.string().refine((v) => StrKey.isValidContract(v), "owner must be a passkey wallet (C… address)"),
        card: z.union([z.string(), z.number()]),
      }).parse(await readJson(req));
      const card = parseCardId(String(input.card));
      const onChain = await readFare("owner_of", [nativeToScVal(card, { type: "u64" })]);
      if (onChain !== input.owner) throw new HttpError(403, "That card is not linked to this wallet.", "NOT_OWNER");
      const by = issued.freezeBy(card);
      if (by === "ops") throw new HttpError(403, "An operator froze this card for fraud. Only an operator can unfreeze it.", "OPS_FREEZE");
      if (by !== "owner") throw new HttpError(409, "This freeze was not recorded as yours. Ask an operator to review it.", "UNKNOWN_FREEZE");
      const admin = Keypair.fromSecret(deps.adminSecret);
      const result = await adminCall("set_card_blocked", [
        nativeToScVal(admin.publicKey(), { type: "address" }),
        nativeToScVal(card, { type: "u64" }),
        nativeToScVal(false, { type: "bool" }),
      ]);
      const row = issued.noteUnfreeze(card, input.owner);
      log("card_owner_unfrozen", { card: card.toString(), owner: input.owner, hash: result.hash });
      return [200, { success: true, data: { ...row, hash: result.hash } }];
    }

    // B2-6: report lost and replace. Old card stays blocked; balance moves via pool refund+credit.
    // Caller must have already set recovery to the pool and frozen the card with a passkey.
    if (req.method === "POST" && url.pathname === "/api/cards/replace") {
      if (!deps.adminSecret || !deps.poolSecret) throw new HttpError(503, "Card replace is not configured.", "NOT_CONFIGURED");
      const input = z.object({
        owner: z.string().refine((v) => StrKey.isValidContract(v), "owner must be a passkey wallet (C… address)"),
        card: z.union([z.string(), z.number()]),
        reason: z.string().min(3).max(200).default("lost"),
      }).parse(await readJson(req));
      const change = cardChangeLimited(input.owner);
      if (change.blocked) {
        throw new HttpError(
          429,
          `Too many card changes for this wallet. Try again in ${retryInWords(change.retryAfterMs)}.`,
          "RATE_LIMITED",
          { retry_after_ms: change.retryAfterMs },
        );
      }
      const oldCard = parseCardId(String(input.card));
      const onChain = await readFare("owner_of", [nativeToScVal(oldCard, { type: "u64" })]);
      if (onChain !== input.owner) throw new HttpError(403, "That card is not linked to this wallet.", "NOT_OWNER");
      const blocked = Boolean(await readFare("card_blocked", [nativeToScVal(oldCard, { type: "u64" })]));
      if (!blocked) throw new HttpError(409, "Freeze the lost card with your passkey first.", "NOT_FROZEN");
      const balance = BigInt(((await readFare("balance", [nativeToScVal(oldCard, { type: "u64" })])) as bigint | number | null) ?? 0);
      const admin = Keypair.fromSecret(deps.adminSecret);
      let refundHash: string | undefined;
      if (balance > 0n) {
        try {
          const refund = await adminCall("ops_refund", [
            nativeToScVal(admin.publicKey(), { type: "address" }),
            nativeToScVal(oldCard, { type: "u64" }),
          ]);
          refundHash = refund.hash;
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          if (!/#9\b|NotRegistered|InvalidAmount|#2\b/.test(message)) throw error;
          // No recovery / already empty: leave stranded balance on the permanently blocked card.
          log("card_replace_refund_skipped", { card: oldCard.toString(), message: message.slice(0, 160) });
        }
      }
      // Keep the old number permanently blocked (idempotent).
      await adminCall("set_card_blocked", [
        nativeToScVal(admin.publicKey(), { type: "address" }),
        nativeToScVal(oldCard, { type: "u64" }),
        nativeToScVal(true, { type: "bool" }),
      ]);
      const newCard = await pickFreeCard();
      const bind = await bindTo(newCard, input.owner);
      let creditHash: string | undefined;
      const moved = refundHash ? balance : 0n;
      if (moved > 0n) {
        const credit = await creditFromPool(newCard, moved, `replace:${oldCard.toString()}:${newCard.toString()}:${bind.hash}`);
        creditHash = credit?.hash;
      }
      const audit = issued.noteReplace(oldCard, newCard, input.owner, input.reason);
      log("card_replaced", { old: oldCard.toString(), neu: newCard.toString(), owner: input.owner, moved: moved.toString(), refundHash, creditHash, bind: bind.hash });
      return [200, {
        success: true,
        data: {
          ...audit,
          old_card: oldCard.toString(),
          new_card: newCard.toString(),
          moved: moved.toString(),
          bind_hash: bind.hash,
          refund_hash: refundHash ?? null,
          credit_hash: creditHash ?? null,
        },
      }];
    }

    async function grantOps(owner: string, via: "invite" | "demo") {
      const wasm = await deps.wasmOf(owner);
      if (!wasm || !deps.policy.smartAccountWasmHashes.has(wasm)) throw new HttpError(403, "The ops role goes only to KwanPass passkey wallets.", "NOT_A_WALLET");
      const admin = Keypair.fromSecret(deps.adminSecret!);
      const call = await prepareSponsoredCall({
        rpcUrl: deps.rpcUrl,
        networkPassphrase: deps.networkPassphrase,
        simSource: deps.simSource,
        contractId: deps.fareEngine,
        method: "set_ops",
        args: [nativeToScVal(admin.publicKey(), { type: "address" }), nativeToScVal(owner, { type: "address" }), nativeToScVal(true)],
      });
      const auth = await signSponsoredCall(call, { [admin.publicKey()]: keypairAuthSigner(deps.adminSecret!, deps.networkPassphrase) });
      const result = await deps.submitter.submit(call.func, auth);
      log(via === "demo" ? "ops_demo_granted" : "ops_enrolled", { owner, hash: result.hash });
      return result;
    }

    // Ops role by invite: the back office signs FareEngine.set_ops(admin, wallet, true).
    // The role is scoped in the contract (block/unblock cards, switch validators); the
    // admin key never leaves this server.
    if (req.method === "POST" && url.pathname === "/api/ops/enrol") {
      if (!deps.adminSecret || !deps.opsInviteCode) throw new HttpError(503, "Ops sign-up is not open on this network. An admin grants the role with scripts/grant-ops-role.sh.", "NOT_CONFIGURED");
      if (issueLimited(`ops:${ip}`)) throw new HttpError(429, "Too many attempts. Try again in an hour.", "RATE_LIMITED");
      const input = enrolSchema.parse(await readJson(req));
      const want = createHash("sha256").update(deps.opsInviteCode).digest();
      const got = createHash("sha256").update(input.code.trim()).digest();
      if (!timingSafeEqual(want, got)) throw new HttpError(403, "That invite code is not valid.", "BAD_CODE");
      const result = await grantOps(input.owner, "invite");
      return [200, { success: true, data: { ...result, owner: input.owner } }];
    }

    // Testnet demo grant (R10-K / B2-4): needs ENABLE_DEMO_OPS and DEMO_OPS_PASSPHRASE.
    if (req.method === "POST" && url.pathname === "/api/ops/demo-grant") {
      if (!deps.enableDemoOps || !deps.adminSecret || !deps.demoOpsPassphrase) {
        throw new HttpError(503, "Demo ops grant is off on this network.", "NOT_CONFIGURED");
      }
      if (issueLimited(`ops-demo:${ip}`)) throw new HttpError(429, "Too many attempts. Try again in an hour.", "RATE_LIMITED");
      const input = z.object({
        owner: z.string().refine((v) => StrKey.isValidContract(v), "owner must be a passkey wallet (C… address)"),
        passphrase: z.string().min(1).max(128),
      }).parse(await readJson(req));
      const want = createHash("sha256").update(deps.demoOpsPassphrase).digest();
      const got = createHash("sha256").update(input.passphrase.trim()).digest();
      if (!timingSafeEqual(want, got)) throw new HttpError(403, "That demo passphrase is not valid.", "BAD_PASSPHRASE");
      const result = await grantOps(input.owner, "demo");
      return [200, { success: true, data: { ...result, owner: input.owner, demo: true } }];
    }

    // B2-4: /ops/system is admin-only. The UI asks with ?who= before loading fare settings.
    if (req.method === "GET" && url.pathname === "/api/ops/admin-gate") {
      const who = (url.searchParams.get("who") ?? "").trim();
      const admin =
        deps.adminPublic
        ?? (deps.adminSecret ? Keypair.fromSecret(deps.adminSecret).publicKey() : "");
      if (!admin) throw new HttpError(503, "Admin gate is not configured.", "NOT_CONFIGURED");
      if (!who || who !== admin) throw new HttpError(403, "Admin access only.", "FORBIDDEN");
      return [200, { success: true, data: { admin: true, who } }];
    }

    // Validator phones: is this device ready to tap? (registered + active + has a ledger account)
    if (req.method === "GET" && url.pathname === "/api/validators/status") {
      const { address } = validatorAddressSchema.parse({ address: url.searchParams.get("address") ?? "" });
      const reg = await readValidator(address);
      const accountExists = deps.accounts ? await deps.accounts.exists(address) : null;
      const enrolmentOpen = deps.enrolmentEnabled === true && Boolean(deps.adminSecret && deps.demoOperator && deps.accounts);
      return [200, { address, registered: reg !== null, active: reg?.active ?? false, operator: reg?.operator ?? null, accountExists, enrolmentOpen, ready: Boolean(reg?.active && accountExists !== false) }];
    }

    // Self-enrol a validator phone for the demo operator. Idempotent: registers only a phone FareEngine
    // does not know (never re-activates one ops switched off, never changes its operator) and creates the
    // ledger account only when it is missing. Capped per IP per hour and per day.
    // Closed unless an admin set enrolmentEnabled. The operator and funder alone do not open it.
    if (req.method === "POST" && url.pathname === "/api/validators/enrol") {
      if (deps.enrolmentEnabled !== true || !deps.adminSecret || !deps.demoOperator || !deps.accounts) throw new HttpError(503, "Validator sign-up is not open on this network. An operator registers the phone in the ops desk.", "NOT_CONFIGURED");
      if (limited(ip) || issueLimited(`validator:${ip}`, deps.enrolPerHour ?? 10)) throw new HttpError(429, "Too many attempts from this network. Try again in an hour.", "RATE_LIMITED");
      const { address } = validatorAddressSchema.parse(await readJson(req));
      const reg = await readValidator(address);
      if (reg && !reg.active) throw new HttpError(403, "This phone was switched off by an operator.", "VALIDATOR_DISABLED");
      const exists = await deps.accounts.exists(address);
      if (reg && exists) return [200, { success: true, data: { address, registered: true, accountCreated: false, already: true } }];
      if (enrolDayLimited()) throw new HttpError(429, "Today's demo sign-ups are used up. Ask an operator to register this phone.", "RATE_LIMITED");
      let registerHash: string | undefined;
      if (!reg) {
        const admin = Keypair.fromSecret(deps.adminSecret);
        const call = await prepareSponsoredCall({
          rpcUrl: deps.rpcUrl,
          networkPassphrase: deps.networkPassphrase,
          simSource: deps.simSource,
          contractId: deps.fareEngine,
          method: "register_validator",
          args: [nativeToScVal(admin.publicKey(), { type: "address" }), nativeToScVal(address, { type: "address" }), nativeToScVal(deps.demoOperator, { type: "address" }), nativeToScVal(true)],
        });
        const auth = await signSponsoredCall(call, { [admin.publicKey()]: keypairAuthSigner(deps.adminSecret, deps.networkPassphrase) });
        registerHash = (await deps.submitter.submit(call.func, auth)).hash;
      }
      let accountHash: string | undefined;
      if (!exists) accountHash = await deps.accounts.create(address);
      log("validator_enrolled", { address, registerHash, accountHash });
      return [200, { success: true, data: { address, registered: true, accountCreated: Boolean(accountHash), registerHash, accountHash } }];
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
      const amount = Number(input.amount).toFixed(2);
      parseGhs(amount);
      let blocked = false;
      try {
        blocked = deps.cardBlocked
          ? await deps.cardBlocked(card)
          : Boolean(await readFare("card_blocked", [nativeToScVal(card, { type: "u64" })]));
      } catch (error) {
        log("card_blocked_read_failed", { card: card.toString(), message: error instanceof Error ? error.message : "read failed" });
      }
      if (blocked) {
        throw new HttpError(409, "This card is frozen. Money can't be added. Report it lost or contact support.", "CARD_FROZEN");
      }
      // B4-1: verification is per rider wallet/phone, not per card memo.
      let ownerAccount: string | null = null;
      try {
        const owner = await readFare("owner_of", [nativeToScVal(card, { type: "u64" })]);
        ownerAccount = typeof owner === "string" ? owner : null;
      } catch {
        ownerAccount = null;
      }
      const holder =
        (ownerAccount ? kyc.find({ account: ownerAccount, role: "rider" }) : null)
        ?? kyc.find({ memo: card.toString(), role: "rider" });
      const review = reviewTopUp(holder, amount, new Date());
      if (!review.ok) throw new HttpError(403, review.message, review.code, { status: review.status, kyc_status: review.kycStatus, upgrade: review.upgrade || undefined });
      const { info, token } = await anchorSession();
      const start = await startInteractiveDeposit(info, token, {
        assetCode: deps.kghs.code,
        assetIssuer: deps.kghs.issuer,
        account: Keypair.fromSecret(deps.poolSecret!).publicKey(),
        amount: input.amount,
        memo: card.toString(),
        memoType: "id",
      });
      if (holder) kyc.noteTopUp(holder.id, amount);
      log("sep24_started", { card: card.toString(), id: start.id });
      return [200, { success: true, data: start }];
    }

    if ((req.method === "GET" || req.method === "PUT") && url.pathname === "/api/kyc") {
      if (limited(ip)) throw new HttpError(429, "Too many requests.", "RATE_LIMITED");
      if (req.method === "GET") {
        const type = url.searchParams.get("type") ?? undefined;
        const role: KycRole | undefined = type === "driver" ? "driver" : type ? "rider" : undefined;
        const customer = kyc.find({
          id: url.searchParams.get("id") ?? undefined,
          account: url.searchParams.get("account") ?? undefined,
          memo: url.searchParams.get("memo") ?? undefined,
          role,
        });
        return [200, { success: true, data: { customer, body: sep12Get(customer, type) } }];
      }
      const parsed = parseCustomerBody(req.headers["content-type"]?.toString() ?? "application/json", await readRaw(req, 8 * 1024));
      if (!parsed.ok) throw new HttpError(400, parsed.message, "verification_needed");
      const decided = kyc.put(parsed.value);
      if (decided.customer && decided.httpStatus === 200) {
        void deps.kycSync?.(parsed.value).catch((error: unknown) => log("kyc_sync_failed", { message: error instanceof Error ? error.message : "sync failed" }));
      }
      log("kyc_put", { role: decided.customer?.role ?? parsed.value.type, status: decided.body.status, tier: decided.customer?.tier });
      if (decided.httpStatus !== 200) {
        throw new HttpError(decided.httpStatus, decided.body.message ?? "More information is needed.", "verification_needed", { status: decided.body.status, fields: decided.body.fields });
      }
      return [200, { success: true, data: { customer: decided.customer, body: decided.body } }];
    }

    const m = /^\/api\/topups\/sep24\/([0-9a-f-]{8,64})$/.exec(url.pathname);
    if (req.method === "GET" && m) {
      const { info, token } = await anchorSession();
      const tx = await getSep24Transaction(info, token, m[1]);
      return [200, { success: true, data: { ...tx, credit: typeof tx.stellar_transaction_id === "string" ? deps.creditReceipt?.(tx.stellar_transaction_id) ?? null : null } }];
    }

    throw new HttpError(404, "Not found.", "NOT_FOUND");
  }

  return createServer(async (req, res) => {
    const origin = req.headers.origin && origins.has(req.headers.origin) ? req.headers.origin : undefined;
    if (req.method === "OPTIONS") {
      res.writeHead(204, {
        ...(origin ? { "access-control-allow-origin": origin, vary: "origin" } : {}),
        "access-control-allow-methods": "GET,POST,PUT,OPTIONS",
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
      if (e instanceof HttpError) return send(res, e.status, { success: false, error: e.code, message: e.message, ...e.extra }, origin);
      if (e instanceof z.ZodError) return send(res, 400, { success: false, error: "BAD_REQUEST", message: e.issues[0]?.message ?? "Bad request." }, origin);
      const message = e instanceof Error ? e.message : String(e);
      log("gateway_error", { message: message.replace(/S[A-Z2-7]{55}/g, "S***") });
      send(res, 502, { success: false, error: "UPSTREAM", message: publicUpstreamMessage(message) }, origin);
    }
  });
}
