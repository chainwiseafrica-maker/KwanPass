import { decidePut, type Customer, type CustomerInput } from "@kwanpass/clients";

const KEY = "kwanpass.kyc.v1";

function readAll(): Customer[] {
  try {
    const raw = localStorage.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as Customer[]) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeAll(rows: Customer[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(rows));
  } catch {
    // Private mode: the check lasts for this visit only.
  }
}

export function rememberKyc(customer: Customer): void {
  writeAll([...readAll().filter((row) => row.id !== customer.id), customer]);
}

export type RiderLookup = {
  /** Passkey wallet C… address. Preferred: one check covers every card on the wallet. */
  account?: string;
  /** Ghana mobile, when known. */
  phone?: string;
};

/**
 * Rider check for a card. Prefer wallet/phone so a second or replacement card
 * inherits the same Accepted check (B4-1). An explicit memo row (including a
 * refused Ghana Card) still wins when present without a wallet match.
 */
export function riderRecord(memo: string, opts: RiderLookup = {}): Customer | null {
  const rows = readAll().filter((row) => row.role === "rider");
  if (opts.account) {
    const byAccount =
      rows.find((row) => row.account === opts.account && row.status === "ACCEPTED")
      ?? rows.find((row) => row.account === opts.account);
    if (byAccount) return byAccount;
  }
  if (opts.phone) {
    const byPhone = rows.find((row) => row.phone === opts.phone && row.status === "ACCEPTED");
    if (byPhone) return byPhone;
  }
  if (!memo) return null;
  return rows.find((row) => row.memo === memo) ?? null;
}

export function driverRecord(account: string): Customer | null {
  if (!account) return null;
  return readAll().find((row) => row.role === "driver" && row.account === account) ?? null;
}

export interface KycSave {
  customer: Customer | null;
  localOnly: boolean;
  message: string;
}

function saveLocal(input: CustomerInput): KycSave {
  const existing = input.type === "driver"
    ? driverRecord(input.account ?? "")
    : riderRecord(input.memo ?? "", { account: input.account, phone: input.mobile_number });
  const decided = decidePut(existing, input, new Date(), existing?.id ?? crypto.randomUUID());
  if (decided.customer) rememberKyc(decided.customer);
  return { customer: decided.customer, localOnly: true, message: decided.body.message ?? decided.customer?.message ?? "Check failed." };
}

/** The static site cannot proxy PUT. The check lives on the gateway. Dev keeps the Vite `/api` proxy. */
export async function kycEndpoint(): Promise<string> {
  if (import.meta.env.DEV && import.meta.env.MODE !== "test" && import.meta.env.VITE_GATEWAY_PROXY !== "0") return "/api/kyc";
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}${import.meta.env.VITE_KWANPASS_CONFIG || "kwanpass.staging.json"}`);
    if (res.ok) {
      const json = (await res.json()) as { gateway?: { url?: string } };
      const url = json.gateway?.url;
      if (typeof url === "string" && url.startsWith("https://")) return `${url.replace(/\/$/, "")}/api/kyc`;
    }
  } catch {
    // Same-origin is the last try. An empty answer still falls back on the phone.
  }
  return "/api/kyc";
}

function asDecision(text: string): { error?: string; message?: string; data?: { customer?: Customer } } | null {
  if (!text.trim()) return null;
  try {
    const body = JSON.parse(text) as { error?: string; message?: string; data?: { customer?: Customer } };
    return body && typeof body === "object" ? body : null;
  } catch {
    return null;
  }
}

/** Prefer the gateway record. An empty or non-JSON answer is not a decision: keep it on the phone. */
export async function submitKyc(input: CustomerInput): Promise<KycSave> {
  try {
    const res = await fetch(await kycEndpoint(), {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
    });
    const body = asDecision(await res.text());
    if (!body || res.status === 404 || body.error === "NOT_FOUND") return saveLocal(input);
    const customer = body.data?.customer;
    if (customer) {
      rememberKyc(customer);
      return { customer, localOnly: false, message: customer.message };
    }
    if (res.ok) return saveLocal(input);
    return { customer: null, localOnly: false, message: body.message ?? "Check failed." };
  } catch {
    return saveLocal(input);
  }
}
