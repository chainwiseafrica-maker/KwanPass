import { scValToNative, xdr } from "@stellar/stellar-sdk";
import { reviewCashOut, reviewDriverOnline, reviewDriverPayout, type Customer, type Review } from "@kwanpass/clients";

const MONEY = new Set(["pay_trip", "withdraw", "withdraw_amount", "owner_withdraw"]);

function ghsFromStroops(stroops: bigint): string {
  const whole = stroops / 10_000_000n;
  const frac = (stroops % 10_000_000n).toString().padStart(7, "0").slice(0, 2);
  return `${whole.toString()}.${frac}`;
}

/** Driver or rider named on a sponsored money call, when the function is one we gate. */
export function moneyParty(funcB64: string): { fn: string; account: string; amountGhs?: string } | null {
  let func: xdr.HostFunction;
  try {
    func = xdr.HostFunction.fromXDR(funcB64, "base64");
  } catch {
    return null;
  }
  if (func.type !== "hostFunctionTypeInvokeContract") return null;
  const fn = func.invokeContract.functionName.toString();
  if (!MONEY.has(fn)) return null;
  const args = func.invokeContract.args;
  let account = "";
  try {
    account = String(scValToNative(args[0]));
  } catch {
    return { fn, account: "" };
  }
  if (fn === "owner_withdraw" || fn === "withdraw_amount") {
    const raw = fn === "owner_withdraw" ? args[3] : args[1];
    try {
      const stroops = BigInt(scValToNative(raw) as bigint | number | string);
      return { fn, account, amountGhs: ghsFromStroops(stroops) };
    } catch {
      return { fn, account };
    }
  }
  return { fn, account };
}

export function reviewRelay(fn: string, account: string, amountGhs: string | undefined, customer: Customer | null, now = new Date()): Review {
  if (!account) {
    return { ok: false, code: "verification_needed", status: "pending_customer_info_update", message: "This payment needs a verified person.", upgrade: false, kycStatus: "NEEDS_INFO" };
  }
  if (fn === "pay_trip" || fn === "withdraw") return reviewDriverOnline(customer);
  if (fn === "withdraw_amount") return reviewDriverPayout(customer, amountGhs ?? "0", now);
  if (fn === "owner_withdraw") return reviewCashOut(customer, amountGhs ?? "0", now);
  return { ok: true };
}
