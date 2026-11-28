import { randomUUID } from "node:crypto";
import { signJwt } from "./jwt.js";

export interface ApTransaction {
  id: string;
  sep: string;
  kind: string;
  status: string;
  amount_expected?: { amount: string; asset: string };
  amount_in?: { amount: string; asset: string };
  amount_out?: { amount: string; asset: string };
  destination_account?: string;
  memo?: string;
  memo_type?: string;
  stellar_transactions?: { id: string }[];
  external_transaction_id?: string;
}

/** Stellar Anchor Platform: Platform API (GET /transactions/:id) + JSON-RPC actions. */
export class PlatformClient {
  constructor(private baseUrl: string, private secret: string, private fetchImpl: typeof fetch = fetch) {}

  private auth(): Record<string, string> {
    return { authorization: `Bearer ${signJwt(this.secret, { aud: ["platform_api"] }, 30)}` };
  }

  async getTransaction(id: string): Promise<ApTransaction> {
    const res = await this.fetchImpl(`${this.baseUrl}/transactions/${encodeURIComponent(id)}`, { headers: this.auth() });
    if (!res.ok) throw new Error(`platform GET /transactions/${id} -> ${res.status} ${await res.text()}`);
    return (await res.json()) as ApTransaction;
  }

  async rpc(method: string, params: Record<string, unknown>): Promise<ApTransaction> {
    const res = await this.fetchImpl(this.baseUrl, {
      method: "POST",
      headers: { "content-type": "application/json", ...this.auth() },
      body: JSON.stringify([{ id: randomUUID(), jsonrpc: "2.0", method, params }]),
    });
    const text = await res.text();
    let body: { result?: ApTransaction; error?: { message?: string; data?: unknown } }[] = [];
    try {
      body = JSON.parse(text);
    } catch {
      throw new Error(`platform rpc ${method} -> ${res.status} ${text.slice(0, 200)}`);
    }
    const first = body[0];
    if (!res.ok || !first || first.error) throw new Error(`platform rpc ${method} failed: ${first?.error?.message ?? res.status} ${JSON.stringify(first?.error?.data ?? "")}`);
    return first.result as ApTransaction;
  }
}
