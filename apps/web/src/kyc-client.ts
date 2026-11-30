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

export function riderRecord(memo: string): Customer | null {
  if (!memo) return null;
  return readAll().find((row) => row.role === "rider" && row.memo === memo) ?? null;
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
  const existing = input.type === "driver" ? driverRecord(input.account ?? "") : riderRecord(input.memo ?? "");
  const decided = decidePut(existing, input, new Date(), existing?.id ?? crypto.randomUUID());
  if (decided.customer) rememberKyc(decided.customer);
  return { customer: decided.customer, localOnly: true, message: decided.body.message ?? decided.customer?.message ?? "Check failed." };
}

/** Prefer the gateway record. If this deploy has no KYC route yet, keep the same decision on the phone. */
export async function submitKyc(input: CustomerInput): Promise<KycSave> {
  try {
    const res = await fetch("/api/kyc", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
    });
    const body = (await res.json().catch(() => ({}))) as { error?: string; message?: string; data?: { customer?: Customer } };
    if (res.status === 404 || body.error === "NOT_FOUND") return saveLocal(input);
    const customer = body.data?.customer;
    if (customer) {
      rememberKyc(customer);
      return { customer, localOnly: false, message: customer.message };
    }
    return { customer: null, localOnly: false, message: body.message ?? "Check failed." };
  } catch {
    return saveLocal(input);
  }
}
