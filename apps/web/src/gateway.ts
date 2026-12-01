/** Browser client for the KwanPass gateway (services/gateway). */
import type { TopUpStatus } from "./topup";
import type { KwanpassClients } from "@kwanpass/clients";

function base(clients: KwanpassClients): string {
  if (!clients.config.gateway) throw new Error("The KwanPass gateway is not configured for this network.");
  // Vite proxies /api in dev, so the page and the gateway share an origin.
  if (import.meta.env.DEV && import.meta.env.MODE !== "test" && import.meta.env.VITE_GATEWAY_PROXY !== "0") return "";
  return clients.config.gateway.url.replace(/\/$/, "");
}

export class GatewayError extends Error {
  constructor(message: string, readonly code: string) {
    super(message);
    this.name = "GatewayError";
  }
}

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { "content-type": "application/json", ...(init?.headers ?? {}) } });
  const body = (await res.json().catch(() => ({}))) as { success?: boolean; data?: T; message?: string; error?: string } & T;
  if (!res.ok || body.success === false) throw new GatewayError(body.message ?? `Gateway error ${res.status}`, body.error ?? "");
  return (body.data ?? body) as T;
}

export function gatewayEnabled(clients: KwanpassClients | null): boolean {
  return Boolean(clients?.config.gateway);
}

export function bindCard(clients: KwanpassClients, card: bigint, owner: string, proof: string) {
  return call<{ hash: string; card: string; owner: string }>(`${base(clients)}/api/cards/bind`, {
    method: "POST",
    body: JSON.stringify({ card: card.toString(), owner, proof }),
  });
}

export function cardOwner(clients: KwanpassClients, card: bigint) {
  return call<{ card: string; owner: string | null }>(`${base(clients)}/api/cards/owner?card=${card.toString()}`);
}

export function startTopUp(clients: KwanpassClients, card: bigint, amount: string) {
  return call<{ id: string; url: string }>(`${base(clients)}/api/topups/sep24`, {
    method: "POST",
    body: JSON.stringify({ card: card.toString(), amount }),
  });
}

export function topUpStatus(clients: KwanpassClients, id: string) {
  return call<TopUpStatus>(`${base(clients)}/api/topups/sep24/${id}`);
}

export function relayEndpoint(clients: KwanpassClients): string {
  return `${base(clients)}/api/relay`;
}

/** A virtual Testnet card, bound on-chain to a new rider's passkey wallet. One per wallet. */
export function issueCard(clients: KwanpassClients, owner: string) {
  return call<{ hash?: string; card: string; owner: string; reused?: boolean }>(`${base(clients)}/api/cards/issue`, {
    method: "POST",
    body: JSON.stringify({ owner }),
  });
}

/** Ask the back office to grant the scoped ops role to this passkey wallet (invite code). */
export function enrolOps(clients: KwanpassClients, owner: string, code: string) {
  return call<{ hash: string; owner: string }>(`${base(clients)}/api/ops/enrol`, {
    method: "POST",
    body: JSON.stringify({ owner, code }),
  });
}

/** Testnet demo grant when the gateway has ENABLE_DEMO_OPS=1 (R10-K). */
export function demoGrantOps(clients: KwanpassClients, owner: string) {
  return call<{ hash: string; owner: string; demo?: boolean }>(`${base(clients)}/api/ops/demo-grant`, {
    method: "POST",
    body: JSON.stringify({ owner }),
  });
}

export function gatewayHealth(clients: KwanpassClients) {
  return call<{ ok?: boolean; demoOps?: boolean; opsEnrol?: boolean }>(`${base(clients)}/api/health`, { method: "GET" });
}

export interface ValidatorStatus {
  address: string;
  registered: boolean;
  active: boolean;
  operator: string | null;
  /** null when the gateway cannot create accounts (enrolment closed). */
  accountExists: boolean | null;
  enrolmentOpen: boolean;
  ready: boolean;
}

/** Is this phone's device key registered with FareEngine and does it have a ledger account? */
export function validatorStatus(clients: KwanpassClients, address: string) {
  return call<ValidatorStatus>(`${base(clients)}/api/validators/status?address=${encodeURIComponent(address)}`);
}

/** Register this phone as a demo validator and create its device account (idempotent). */
export function enrolValidator(clients: KwanpassClients, address: string) {
  return call<{ address: string; registered: boolean; accountCreated: boolean; already?: boolean }>(`${base(clients)}/api/validators/enrol`, {
    method: "POST",
    body: JSON.stringify({ address }),
  });
}
