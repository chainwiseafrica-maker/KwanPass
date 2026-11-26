async function post<T>(path: string, body: unknown): Promise<T> {
  const response = await fetch(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const payload = (await response.json()) as { error?: string };
  if (!response.ok) {
    throw new Error(payload.error || "The demo service rejected the request.");
  }
  return payload as T;
}

export interface TxResult {
  txHash: string;
}

export function demoTopUp(card: string, ghs: string): Promise<TxResult & { balance: string }> {
  return post("/api/demo/top-up", { card, ghs });
}

export function demoBlock(card: string, blocked: boolean): Promise<TxResult & { blocked: boolean }> {
  return post("/api/demo/block", { card, blocked });
}

export function demoTap(
  card: string,
  mode: number,
  km: number,
): Promise<TxResult & { charged: string; discounted: boolean; capRemaining: string }> {
  return post("/api/demo/tap", { card, mode, km });
}

export function demoPayTrip(
  card: string,
  metres: number,
  waitSecs: number,
): Promise<TxResult & { charged: string; pending: string; payout: string }> {
  return post("/api/demo/pay-trip", { card, metres, waitSecs });
}

export function demoWithdraw(): Promise<TxResult & { amount: string; pending: string }> {
  return post("/api/demo/withdraw", {});
}

export async function demoReady(): Promise<string | null> {
  const response = await fetch("/api/demo/ready");
  const payload = (await response.json()) as { ok?: boolean; error?: string };
  return payload.ok ? null : payload.error || "Demo mode is not configured.";
}
