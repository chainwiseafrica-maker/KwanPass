import {
  createClients,
  defaultNetwork,
  explainError,
  formatGhs,
  loadHistory,
  parseCardId,
  parseGhs,
  readBalance,
  readCfg,
  readPending,
  readSpentToday,
  signerFromSecret,
  statusCode,
  submitBlock,
  submitPayTrip,
  submitRegisterValidator,
  submitSetCfg,
  submitSetSplit,
  submitSetTariff,
  submitTap,
  submitTapBatch,
  submitTopUp,
  submitWithdraw,
  tapEventForTx,
  type ErrorScope,
} from "@kwanpass/clients";
import { adminAccess, demoCardAllowed, demoEnabled, demoMaxTopUp, isAdminRoute, topUpOverCap } from "./demo-guard.js";
import { signBody } from "./hmac.js";
import { loadDemoSecrets, loadWebhookSecret, paymentApiBase, type DemoSecrets } from "./secrets.js";

const clients = createClients(defaultNetwork);

let secrets: DemoSecrets | null = null;
let secretError = "Demo keys are not loaded.";

try {
  secrets = loadDemoSecrets(defaultNetwork);
  secretError = "";
} catch (error) {
  secretError = error instanceof Error ? error.message : "Demo keys are not loaded.";
}

function json(status: number, body: unknown): { status: number; body: unknown } {
  return { status, body };
}

async function forwardSigned(
  pathname: string,
  rawBody: string,
  idempotencyKey?: string,
): Promise<{ status: number; body: unknown }> {
  let secret = "";
  try {
    secret = loadWebhookSecret();
  } catch (error) {
    const message = error instanceof Error ? error.message : "The payment signer is not configured.";
    return json(503, { error: message });
  }
  const timestamp = String(Math.floor(Date.now() / 1000));
  const response = await fetch(`${paymentApiBase()}${pathname}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-kwanpass-timestamp": timestamp,
      "x-kwanpass-signature": signBody(secret, timestamp, rawBody),
      ...(idempotencyKey ? { "idempotency-key": idempotencyKey } : {}),
    },
    body: rawBody,
  });
  const text = await response.text();
  try {
    return json(response.status, JSON.parse(text) as unknown);
  } catch {
    return json(response.status, { error: "The payment service did not return JSON." });
  }
}

function requireSecrets(): DemoSecrets {
  if (!secrets) throw new Error(secretError);
  return secrets;
}

async function readJson(raw: string): Promise<Record<string, unknown>> {
  if (!raw.trim()) return {};
  const parsed: unknown = JSON.parse(raw);
  if (typeof parsed !== "object" || parsed === null) {
    throw new Error("Expected a JSON object.");
  }
  return parsed as Record<string, unknown>;
}

function asString(source: Record<string, unknown>, key: string): string {
  const value = source[key];
  if (typeof value !== "string" && typeof value !== "number") {
    throw new Error(`Missing ${key}.`);
  }
  return String(value);
}

function rejectForeignCard(card: bigint): { status: number; body: unknown } | null {
  if (demoCardAllowed(card)) return null;
  return json(403, { error: "That card is outside the public demo range." });
}

function refuseAdmin(pathname: string, adminHeader: string | undefined): { status: number; body: unknown } | null {
  if (!isAdminRoute(pathname)) return null;
  const access = adminAccess(adminHeader);
  if (access === "disabled") return json(403, { error: "Admin routes are disabled." });
  if (access === "denied") return json(403, { error: "Admin token was rejected." });
  return null;
}

export async function handleDemoApi(
  method: string,
  pathname: string,
  rawBody: string,
  adminHeader?: string,
  idempotencyKey?: string,
): Promise<{ status: number; body: unknown }> {
  try {
    if (method === "POST") {
      const refused = refuseAdmin(pathname, adminHeader);
      if (refused) return refused;
    }
    if (method === "GET" && pathname === "/api/health") {
      const cap = demoMaxTopUp();
      return json(200, {
        ok: true,
        network: "testnet",
        demo: cap !== null,
        ...(cap !== null ? { maxTopUp: formatGhs(cap) } : {}),
        directTopUp: process.env.ALLOW_DEMO_TOPUP === "1",
      });
    }
    if (method === "GET" && pathname === "/api/demo/ready") {
      return secrets
        ? json(200, { ok: true })
        : json(503, { ok: false, error: secretError });
    }
    if (method === "POST" && pathname === "/api/topup/initiate") {
      const limited = topUpOverCap(rawBody, "amount");
      if (limited) return json(400, { error: limited });
      if (demoEnabled()) {
        try {
          const parsed = JSON.parse(rawBody) as { card?: unknown };
          const card = parseCardId(String(parsed.card ?? ""));
          const foreign = rejectForeignCard(card);
          if (foreign) return foreign;
        } catch (error) {
          const message = error instanceof Error ? error.message : "Enter a card number.";
          return json(400, { error: message });
        }
      }
      return forwardSigned(pathname, rawBody, idempotencyKey);
    }
    if (method === "POST" && pathname === "/api/cashout") {
      return forwardSigned(pathname, rawBody, idempotencyKey);
    }
    if (method !== "POST") return json(404, { error: "Not found." });

    const body = await readJson(rawBody);

    if (pathname === "/api/demo/top-up") {
      if (process.env.ALLOW_DEMO_TOPUP !== "1") {
        return json(403, { error: "Direct demo top-up is off. Use MoMo or card top-up." });
      }
      const card = parseCardId(asString(body, "card"));
      const foreign = rejectForeignCard(card);
      if (foreign) return foreign;
      const keys = requireSecrets();
      const amount = parseGhs(asString(body, "ghs"));
      const cap = demoMaxTopUp();
      if (cap !== null && amount > cap) {
        return json(400, { error: `Demo top-up is capped at ${formatGhs(cap)} KGHS.` });
      }
      const signer = signerFromSecret(keys.pool, defaultNetwork.networkPassphrase);
      const sent = await submitTopUp(clients, signer, card, amount);
      const balance = await readBalance(clients, card);
      return json(200, { txHash: sent.hash, balance: balance.toString() });
    }

    if (pathname === "/api/demo/block") {
      const refused = refuseAdmin(pathname, adminHeader);
      if (refused) return refused;
      const keys = requireSecrets();
      const card = parseCardId(asString(body, "card"));
      const blocked = body.blocked === true;
      const signer = signerFromSecret(keys.admin, defaultNetwork.networkPassphrase);
      const sent = await submitBlock(clients, signer, card, blocked);
      return json(200, { txHash: sent.hash, blocked });
    }

    if (pathname === "/api/demo/tap") {
      const card = parseCardId(asString(body, "card"));
      const foreign = rejectForeignCard(card);
      if (foreign) return foreign;
      const keys = requireSecrets();
      const mode = Number(body.mode);
      const km = Number(body.km);
      if (mode !== 1 && mode !== 2) throw new Error("Choose bus or train.");
      if (!Number.isInteger(km) || km < 0) throw new Error("Enter kilometres as a whole number.");
      const signer = signerFromSecret(keys.validator, defaultNetwork.networkPassphrase);
      const sent = await submitTap(clients, signer, card, mode, km);
      let event = null;
      let history = await loadHistory(clients, card);
      for (let attempt = 0; attempt < 8; attempt += 1) {
        event = await tapEventForTx(clients, sent.hash);
        history = await loadHistory(clients, card);
        if (event && history.some((entry) => entry.txHash === sent.hash)) break;
        await new Promise((resolve) => setTimeout(resolve, 750));
      }
      const [spent, cfg] = await Promise.all([readSpentToday(clients, card), readCfg(clients)]);
      const left = cfg.daily_cap > spent ? cfg.daily_cap - spent : 0n;
      return json(200, {
        txHash: sent.hash,
        charged: sent.result.toString(),
        discounted: event?.discounted ?? false,
        mode,
        capRemaining: left.toString(),
      });
    }

    if (pathname === "/api/demo/pay-trip") {
      const card = parseCardId(asString(body, "card"));
      const foreign = rejectForeignCard(card);
      if (foreign) return foreign;
      const keys = requireSecrets();
      const metres = Number(body.metres);
      const waitSecs = Number(body.waitSecs);
      if (!Number.isInteger(metres) || metres < 0) throw new Error("Enter metres as a whole number.");
      if (!Number.isInteger(waitSecs) || waitSecs < 0) throw new Error("Enter waiting time as whole seconds.");
      const signer = signerFromSecret(keys.driver, defaultNetwork.networkPassphrase);
      const before = await readPending(clients, signer.publicKey ?? "");
      const sent = await submitPayTrip(clients, signer, card, metres, waitSecs);
      const pending = await readPending(clients, signer.publicKey ?? "");
      return json(200, {
        txHash: sent.hash,
        charged: sent.result.toString(),
        pending: pending.toString(),
        payout: (pending - before).toString(),
      });
    }

    if (pathname === "/api/demo/withdraw") {
      const refused = refuseAdmin(pathname, adminHeader);
      if (refused) return refused;
      const keys = requireSecrets();
      const signer = signerFromSecret(keys.driver, defaultNetwork.networkPassphrase);
      const sent = await submitWithdraw(clients, signer);
      const pending = await readPending(clients, signer.publicKey ?? "");
      return json(200, {
        txHash: sent.hash,
        amount: sent.result.toString(),
        pending: pending.toString(),
      });
    }

    if (pathname === "/api/demo/withdraw-operator") {
      const refused = refuseAdmin(pathname, adminHeader);
      if (refused) return refused;
      const keys = requireSecrets();
      const signer = signerFromSecret(keys.operator, defaultNetwork.networkPassphrase);
      const sent = await submitWithdraw(clients, signer);
      const pending = await readPending(clients, signer.publicKey ?? "");
      return json(200, {
        txHash: sent.hash,
        amount: sent.result.toString(),
        pending: pending.toString(),
      });
    }

    if (pathname === "/api/demo/tap-batch") {
      if (!Array.isArray(body.taps)) throw new Error("Missing taps.");
      const taps = body.taps.map((item) => {
        if (typeof item !== "object" || item === null) throw new Error("Each tap must be an object.");
        const row = item as Record<string, unknown>;
        const mode = Number(row.mode);
        const km = Number(row.km);
        if (mode !== 1 && mode !== 2) throw new Error("Choose bus or train.");
        if (!Number.isInteger(km) || km < 0) throw new Error("Enter kilometres as a whole number.");
        const card = parseCardId(asString(row, "card"));
        if (!demoCardAllowed(card)) {
          throw new Error("OUT_OF_RANGE");
        }
        return {
          card,
          mode,
          km,
          clientSeq: BigInt(asString(row, "clientSeq")),
        };
      });
      const keys = requireSecrets();
      const signer = signerFromSecret(keys.validator, defaultNetwork.networkPassphrase);
      const sent = await submitTapBatch(clients, signer, taps);
      return json(200, {
        txHash: sent.hash,
        results: sent.result.map((row) => ({
          clientSeq: row.clientSeq.toString(),
          card: row.card.toString(),
          status: statusCode(row.status),
          charged: row.charged.toString(),
          discounted: row.discounted,
        })),
      });
    }

    if (pathname === "/api/demo/set-cfg") {
      const refused = refuseAdmin(pathname, adminHeader);
      if (refused) return refused;
      const keys = requireSecrets();
      const signer = signerFromSecret(keys.admin, defaultNetwork.networkPassphrase);
      const sent = await submitSetCfg(clients, signer, {
        bus_fare: BigInt(asString(body, "busFare")),
        train_fare: BigInt(asString(body, "trainFare")),
        daily_cap: BigInt(asString(body, "dailyCap")),
        discount_bps: Number(body.discountBps),
        window_secs: BigInt(asString(body, "windowSecs")),
      });
      return json(200, { txHash: sent.hash });
    }

    if (pathname === "/api/demo/set-tariff") {
      const refused = refuseAdmin(pathname, adminHeader);
      if (refused) return refused;
      const keys = requireSecrets();
      const signer = signerFromSecret(keys.admin, defaultNetwork.networkPassphrase);
      const sent = await submitSetTariff(
        clients,
        signer,
        Number(body.version),
        Number(body.mode),
        BigInt(asString(body, "base")),
        BigInt(asString(body, "perKm")),
        BigInt(asString(body, "perMinWait")),
      );
      return json(200, { txHash: sent.hash });
    }

    if (pathname === "/api/demo/register-validator") {
      const refused = refuseAdmin(pathname, adminHeader);
      if (refused) return refused;
      const keys = requireSecrets();
      const signer = signerFromSecret(keys.admin, defaultNetwork.networkPassphrase);
      const sent = await submitRegisterValidator(
        clients,
        signer,
        asString(body, "validator"),
        asString(body, "operator"),
        body.active === true,
      );
      return json(200, { txHash: sent.hash });
    }

    if (pathname === "/api/demo/set-split") {
      const refused = refuseAdmin(pathname, adminHeader);
      if (refused) return refused;
      const keys = requireSecrets();
      const signer = signerFromSecret(keys.admin, defaultNetwork.networkPassphrase);
      const sent = await submitSetSplit(clients, signer, asString(body, "operator"), {
        operatorBps: Number(body.operatorBps),
        driverBps: Number(body.driverBps),
        unionBps: Number(body.unionBps),
        platformBps: Number(body.platformBps),
      });
      return json(200, { txHash: sent.hash });
    }

    return json(404, { error: "Not found." });
  } catch (error) {
    const scope: ErrorScope = pathname.includes("pay-trip")
      ? "payment"
      : pathname.includes("withdraw") || pathname.includes("set-split")
        ? "settlement"
        : pathname.includes("set-tariff")
          ? "taxi"
          : "fare";
    if (error instanceof Error && error.message === "OUT_OF_RANGE") {
      return json(403, { error: "That card is outside the public demo range." });
    }
    const message = error instanceof SyntaxError ? "The request was not valid JSON." : explainError(error, scope);
    return json(400, { error: message });
  }
}
