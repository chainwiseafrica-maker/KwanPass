import { Keypair, Transaction, TransactionBuilder } from "@stellar/stellar-sdk";

export interface Sep24Start {
  transferServer: string;
  webAuthEndpoint?: string;
  secret: string;
  assetCode: string;
  assetIssuer?: string;
  amount: string;
  networkPassphrase: string;
  fetchImpl?: typeof fetch;
}

type JsonRecord = Record<string, unknown>;

/**
 * Ask a SEP-24 anchor for an interactive deposit URL.
 * Returns an error string when the anchor does not list the asset or the
 * handshake fails. The caller keeps the sandbox URL in that case.
 */
export async function startSep24Deposit(input: Sep24Start): Promise<{ url: string } | { error: string }> {
  const fetchImpl = input.fetchImpl ?? fetch;
  const transfer = input.transferServer.replace(/\/$/, "");
  let account: string;
  try {
    account = Keypair.fromSecret(input.secret).publicKey();
  } catch {
    return { error: "The anchor account key could not be read." };
  }

  const info = await getJson(fetchImpl, `${transfer}/info`);
  if (!info.ok) return { error: info.error };
  const deposit = nested(info.json, "deposit", input.assetCode);
  if (!deposit || deposit.enabled !== true) {
    return { error: `The anchor does not take ${input.assetCode} deposits.` };
  }

  const authEndpoint = input.webAuthEndpoint?.replace(/\/$/, "") || authFromTransfer(transfer);
  if (!authEndpoint) {
    return { error: "ANCHOR_WEB_AUTH_URL is required for this anchor." };
  }

  const challengeUrl = `${authEndpoint}?account=${encodeURIComponent(account)}`;
  const challenge = await getJson(fetchImpl, challengeUrl);
  if (!challenge.ok) return { error: challenge.error };
  const challengeXdr = typeof challenge.json.transaction === "string" ? challenge.json.transaction : "";
  if (!challengeXdr) return { error: "The anchor did not return a SEP-10 challenge." };

  let signed: string;
  try {
    const parsed = TransactionBuilder.fromXDR(challengeXdr, input.networkPassphrase);
    if (!(parsed instanceof Transaction)) {
      return { error: "The SEP-10 challenge was not a transaction." };
    }
    parsed.sign(Keypair.fromSecret(input.secret));
    signed = parsed.toXDR();
  } catch {
    return { error: "The SEP-10 challenge could not be signed." };
  }

  const tokenResponse = await fetchImpl(authEndpoint, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ transaction: signed }),
  });
  const tokenJson = await readJson(tokenResponse);
  if (!tokenResponse.ok || typeof tokenJson.token !== "string") {
    return { error: `SEP-10 token request failed (${tokenResponse.status}).` };
  }

  const body = new URLSearchParams({
    asset_code: input.assetCode,
    account,
    amount: input.amount,
  });
  if (input.assetIssuer) body.set("asset_issuer", input.assetIssuer);
  const interactive = await fetchImpl(`${transfer}/transactions/deposit/interactive`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${tokenJson.token}`,
      "content-type": "application/x-www-form-urlencoded",
    },
    body,
  });
  const interactiveJson = await readJson(interactive);
  if (!interactive.ok || typeof interactiveJson.url !== "string" || !interactiveJson.url.startsWith("https://")) {
    return { error: `SEP-24 interactive deposit failed (${interactive.status}).` };
  }
  return { url: interactiveJson.url };
}

function authFromTransfer(transfer: string): string | null {
  try {
    const url = new URL(transfer);
    if (url.pathname.replace(/\/$/, "") !== "/sep24") return null;
    return `${url.origin}/auth`;
  } catch {
    return null;
  }
}

async function getJson(
  fetchImpl: typeof fetch,
  url: string,
): Promise<{ ok: true; json: JsonRecord } | { ok: false; error: string }> {
  try {
    const response = await fetchImpl(url);
    const json = await readJson(response);
    if (!response.ok) return { ok: false, error: `Anchor request failed (${response.status}).` };
    return { ok: true, json };
  } catch {
    return { ok: false, error: "The anchor could not be reached." };
  }
}

async function readJson(response: Response): Promise<JsonRecord> {
  try {
    const value: unknown = await response.json();
    if (typeof value === "object" && value !== null) return value as JsonRecord;
  } catch {
    return {};
  }
  return {};
}

function nested(source: JsonRecord, group: string, code: string): { enabled?: boolean } | null {
  const bucket = source[group];
  if (!bucket || typeof bucket !== "object") return null;
  const asset = (bucket as JsonRecord)[code];
  if (!asset || typeof asset !== "object") return null;
  return asset as { enabled?: boolean };
}
