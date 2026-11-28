/**
 * SEP-10 + SEP-24 wallet client. KwanPass's custodial pool account is the
 * wallet: it authenticates with SEP-10 and opens an interactive deposit whose
 * memo is the card id, so the anchor's on-chain KGHS payment lands in the pool
 * tagged with the card. The pool watcher then credits the card on-chain.
 *
 * Works against any SEP-1/10/24 anchor (our Anchor Platform deployment or
 * testanchor.stellar.org).
 */
import { Keypair, Transaction, WebAuth } from "@stellar/stellar-sdk";

export interface AnchorInfo {
  homeDomain: string;
  webAuthEndpoint: string;
  transferServer: string;
  signingKey: string;
  networkPassphrase: string;
}

function baseUrl(homeDomain: string): string {
  return homeDomain.startsWith("localhost") || homeDomain.startsWith("127.0.0.1") ? `http://${homeDomain}` : `https://${homeDomain}`;
}

export async function discoverAnchor(homeDomain: string, fetchImpl: typeof fetch = fetch): Promise<AnchorInfo> {
  const res = await fetchImpl(`${baseUrl(homeDomain)}/.well-known/stellar.toml`);
  if (!res.ok) throw new Error(`stellar.toml for ${homeDomain} returned ${res.status}`);
  const toml = parseToml(await res.text());
  const need = (k: string) => {
    const v = toml[k];
    if (typeof v !== "string" || !v) throw new Error(`stellar.toml for ${homeDomain} is missing ${k}`);
    return v;
  };
  return {
    homeDomain,
    webAuthEndpoint: need("WEB_AUTH_ENDPOINT"),
    transferServer: need("TRANSFER_SERVER_SEP0024"),
    signingKey: need("SIGNING_KEY"),
    networkPassphrase: need("NETWORK_PASSPHRASE"),
  };
}

/** Minimal top-level TOML string reader (keys we need are top-level strings). */
function parseToml(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (line.startsWith("[")) break;
    const m = /^([A-Z0-9_]+)\s*=\s*"([^"]*)"/.exec(line);
    if (m) out[m[1]] = m[2];
  }
  return out;
}

export async function sep10Token(anchor: AnchorInfo, signer: Keypair, fetchImpl: typeof fetch = fetch): Promise<string> {
  const account = signer.publicKey();
  const url = new URL(anchor.webAuthEndpoint);
  url.searchParams.set("account", account);
  url.searchParams.set("home_domain", anchor.homeDomain);
  const challengeRes = await fetchImpl(url);
  const challenge = (await challengeRes.json()) as { transaction?: string; network_passphrase?: string; error?: string };
  if (!challengeRes.ok || !challenge.transaction) throw new Error(`SEP-10 challenge failed: ${challenge.error ?? challengeRes.status}`);
  const passphrase = challenge.network_passphrase ?? anchor.networkPassphrase;
  if (passphrase !== anchor.networkPassphrase) throw new Error("SEP-10 challenge is for a different network.");
  const webAuthDomain = new URL(anchor.webAuthEndpoint).host;
  // Verifies server signature, sequence 0, time bounds, home domain and web_auth_domain.
  WebAuth.readChallengeTx(challenge.transaction, anchor.signingKey, passphrase, anchor.homeDomain, webAuthDomain);
  const tx = new Transaction(challenge.transaction, passphrase);
  tx.sign(signer);
  const tokenRes = await fetchImpl(anchor.webAuthEndpoint, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ transaction: tx.toXDR() }),
  });
  const token = (await tokenRes.json()) as { token?: string; error?: string };
  if (!tokenRes.ok || !token.token) throw new Error(`SEP-10 token failed: ${token.error ?? tokenRes.status}`);
  return token.token;
}

export interface DepositStart {
  id: string;
  url: string;
}

export async function startInteractiveDeposit(
  anchor: AnchorInfo,
  token: string,
  input: { assetCode: string; assetIssuer?: string; account: string; amount?: string; memo?: string; memoType?: "id" | "text" },
  fetchImpl: typeof fetch = fetch,
): Promise<DepositStart> {
  const body: Record<string, string> = { asset_code: input.assetCode, account: input.account, lang: "en" };
  if (input.assetIssuer) body.asset_issuer = input.assetIssuer;
  if (input.amount) body.amount = input.amount;
  if (input.memo) {
    body.memo = input.memo;
    body.memo_type = input.memoType ?? "id";
  }
  const res = await fetchImpl(`${anchor.transferServer.replace(/\/$/, "")}/transactions/deposit/interactive`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  const json = (await res.json()) as { id?: string; url?: string; error?: string; type?: string };
  if (!res.ok || !json.id || !json.url) throw new Error(`SEP-24 deposit failed: ${json.error ?? res.status}`);
  return { id: json.id, url: json.url };
}

export async function getSep24Transaction(anchor: AnchorInfo, token: string, id: string, fetchImpl: typeof fetch = fetch): Promise<Record<string, unknown>> {
  const res = await fetchImpl(`${anchor.transferServer.replace(/\/$/, "")}/transaction?id=${encodeURIComponent(id)}`, {
    headers: { authorization: `Bearer ${token}` },
  });
  const json = (await res.json()) as { transaction?: Record<string, unknown>; error?: string };
  if (!res.ok || !json.transaction) throw new Error(`SEP-24 status failed: ${json.error ?? res.status}`);
  return json.transaction;
}

export async function sep24Info(anchor: AnchorInfo, fetchImpl: typeof fetch = fetch): Promise<Record<string, unknown>> {
  const res = await fetchImpl(`${anchor.transferServer.replace(/\/$/, "")}/info`);
  return (await res.json()) as Record<string, unknown>;
}
