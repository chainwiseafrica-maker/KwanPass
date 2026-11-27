import { apiPath, signerPath } from "./endpoints";

function idempotencyKey(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return `kp${[...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}

let topUpFlight: Promise<{
  payment_ref: string;
  status: string;
  card: string;
  amount: string;
  method: "momo" | "card";
  tx_hash: string | null;
  sandbox: boolean;
  confirmation_url: string;
}> | null = null;
let topUpKey: string | null = null;

async function post<T>(path: string, body: unknown, headers?: Record<string, string>): Promise<T> {
  const response = await fetch(path, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
  const payload = (await response.json()) as { error?: string };
  if (!response.ok) {
    throw new Error(payload.error || "The service rejected the request.");
  }
  return payload as T;
}

async function get<T>(path: string): Promise<T> {
  const response = await fetch(path);
  const payload = (await response.json()) as { error?: string };
  if (!response.ok) {
    throw new Error(payload.error || "The service rejected the request.");
  }
  return payload as T;
}

export interface TxResult {
  txHash: string;
}

export function demoTopUp(card: string, ghs: string): Promise<TxResult & { balance: string }> {
  return post(signerPath("/api/demo/top-up"), { card, ghs });
}

export function demoBlock(card: string, blocked: boolean): Promise<TxResult & { blocked: boolean }> {
  return post(signerPath("/api/demo/block"), { card, blocked });
}

export function demoTap(
  card: string,
  mode: number,
  km: number,
): Promise<TxResult & { charged: string; discounted: boolean; capRemaining: string }> {
  return post(signerPath("/api/demo/tap"), { card, mode, km });
}

export function demoPayTrip(
  card: string,
  metres: number,
  waitSecs: number,
): Promise<TxResult & { charged: string; pending: string; payout: string }> {
  return post(signerPath("/api/demo/pay-trip"), { card, metres, waitSecs });
}

export function demoWithdraw(): Promise<TxResult & { amount: string; pending: string }> {
  return post(signerPath("/api/demo/withdraw"), {});
}

export interface DemoTapRow {
  card: string;
  mode: number;
  km: number;
  clientSeq: string;
}

export interface DemoTapResult {
  clientSeq: string;
  card: string;
  status: number;
  charged: string;
  discounted: boolean;
}

export function demoTapBatch(taps: DemoTapRow[]): Promise<TxResult & { results: DemoTapResult[] }> {
  return post(signerPath("/api/demo/tap-batch"), { taps });
}

export function demoSetCfg(body: {
  busFare: string;
  trainFare: string;
  dailyCap: string;
  discountBps: number;
  windowSecs: string;
}): Promise<TxResult> {
  return post(signerPath("/api/demo/set-cfg"), body);
}

export function demoSetTariff(body: {
  version: number;
  mode: number;
  base: string;
  perKm: string;
  perMinWait: string;
}): Promise<TxResult> {
  return post(signerPath("/api/demo/set-tariff"), body);
}

export function demoRegisterValidator(body: {
  validator: string;
  operator: string;
  active: boolean;
}): Promise<TxResult> {
  return post(signerPath("/api/demo/register-validator"), body);
}

export function demoSetSplit(body: {
  operator: string;
  operatorBps: number;
  driverBps: number;
  unionBps: number;
  platformBps: number;
}): Promise<TxResult> {
  return post(signerPath("/api/demo/set-split"), body);
}

export function demoOperatorWithdraw(): Promise<TxResult & { amount: string; pending: string }> {
  return post(signerPath("/api/demo/withdraw-operator"), {});
}

export interface TopUpStart {
  payment_ref: string;
  status: string;
  card: string;
  amount: string;
  method: "momo" | "card";
  tx_hash: string | null;
  sandbox: boolean;
  confirmation_url: string;
}

export function initiateTopUp(body: { card: string; amount: string; method: "momo" | "card" }): Promise<TopUpStart> {
  if (topUpFlight) return topUpFlight;
  topUpKey = topUpKey ?? idempotencyKey();
  const key = topUpKey;
  const flight = post<TopUpStart>(signerPath("/api/topup/initiate"), body, { "idempotency-key": key }).finally(() => {
    topUpFlight = null;
    topUpKey = null;
  });
  topUpFlight = flight;
  return flight;
}

export function paymentStatus(ref: string): Promise<TopUpStart> {
  return get(apiPath(`/api/payments/${encodeURIComponent(ref)}`));
}

export interface CashoutResult {
  ok: true;
  sandbox: true;
  role: "driver" | "operator";
  payout_ref: string;
  phone: string;
  amount: string;
  tx_hash: string;
  recipient: string;
  receipt: {
    title: string;
    network: string;
    reference: string;
    amount_stroops: string;
    tx_hash: string;
  };
}

export function requestCashout(body: { role: "driver" | "operator"; phone: string }): Promise<CashoutResult> {
  return post(signerPath("/api/cashout"), body, { "idempotency-key": idempotencyKey() });
}

export async function demoReady(): Promise<string | null> {
  const response = await fetch(signerPath("/api/demo/ready"));
  const payload = (await response.json()) as { ok?: boolean; error?: string };
  return payload.ok ? null : payload.error || "The signer is not available.";
}
