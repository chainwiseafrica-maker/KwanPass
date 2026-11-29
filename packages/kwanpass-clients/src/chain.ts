import type { AssembledTransaction } from "@stellar/stellar-sdk/contract";
import type { FareCfg } from "../generated/fare-engine/src/index.js";
import type { AccountSigner, KwanpassClients } from "./clients.js";
import { writeOptions } from "./clients.js";
import { ECONOMICS, MODE_BUS, MODE_TRAIN } from "./fare.js";
import type { HistoryEntry } from "./history.js";
import { spentToday } from "./history.js";
import { statusCode } from "./offline.js";

export interface Submitted<T> {
  result: T;
  hash: string;
}

async function signIfNeeded<T>(tx: AssembledTransaction<T>, signer: AccountSigner): Promise<void> {
  let pending: string[] = [];
  try {
    pending = tx.needsNonInvokerSigningBy();
  } catch {
    pending = [];
  }
  if (pending.length > 0) {
    await tx.signAuthEntries({
      signAuthEntry: signer.signAuthEntry,
      address: signer.publicKey,
    });
  }
}

export async function submit<T>(tx: AssembledTransaction<T>, signer: AccountSigner): Promise<Submitted<T>> {
  await signIfNeeded(tx, signer);
  const sent = await tx.signAndSend({ signTransaction: signer.signTransaction });
  const hash = sent.sendTransactionResponse?.hash;
  if (!hash) {
    throw new Error("The network did not return a transaction hash.");
  }
  return { result: sent.result, hash };
}

export async function readBalance(clients: KwanpassClients, card: bigint): Promise<bigint> {
  const tx = await clients.fare.balance({ card });
  return tx.result;
}

export async function readPending(clients: KwanpassClients, recipient: string): Promise<bigint> {
  const tx = await clients.settlement.pending({ recipient });
  return tx.result;
}

export async function readQuote(
  clients: KwanpassClients,
  metres: number,
  waitSecs: number,
): Promise<bigint> {
  const tx = await clients.taxi.quote({
    version: clients.config.tariff.version,
    mode: clients.config.tariff.mode,
    metres,
    wait_secs: waitSecs,
  });
  return tx.result;
}

export async function submitTopUp(
  clients: KwanpassClients,
  signer: AccountSigner,
  card: bigint,
  amount: bigint,
  paymentRef: Uint8Array = crypto.getRandomValues(new Uint8Array(32)),
): Promise<Submitted<boolean>> {
  const tx = await clients.fare.top_up_ref(
    { payer: signer.publicKey ?? "", card, amount, payment_ref: paymentRef },
    writeOptions(signer),
  );
  return submit(tx, signer);
}

export async function submitBlock(
  clients: KwanpassClients,
  signer: AccountSigner,
  card: bigint,
  blocked: boolean,
): Promise<Submitted<void>> {
  const tx = await clients.fare.set_card_blocked(
    { admin: signer.publicKey ?? "", card, blocked },
    writeOptions(signer),
  );
  return submit(tx, signer);
}

export async function submitTap(
  clients: KwanpassClients,
  signer: AccountSigner,
  card: bigint,
  mode: number,
  km: number,
  clientSeq: bigint,
): Promise<Submitted<TapBatchOutput>> {
  const tx = await clients.fare.tap_seq(
    { validator: signer.publicKey ?? "", card, mode, km, client_seq: clientSeq },
    writeOptions(signer),
  );
  const sent = await submit(tx, signer);
  const row = sent.result;
  return {
    hash: sent.hash,
    result: {
      clientSeq: row.client_seq,
      card: row.card,
      status: statusCode(row.status),
      charged: row.charged,
      discounted: row.discounted,
    },
  };
}

export function randomTripHash(): Uint8Array {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return bytes;
}

export async function submitPayTrip(
  clients: KwanpassClients,
  signer: AccountSigner,
  card: bigint,
  metres: number,
  waitSecs: number,
  tripHash: Uint8Array = randomTripHash(),
): Promise<Submitted<bigint>> {
  const tx = await clients.taxi.pay_trip(
    {
      driver: signer.publicKey ?? "",
      card,
      version: clients.config.tariff.version,
      mode: clients.config.tariff.mode,
      metres,
      wait_secs: waitSecs,
      trip_hash: tripHash,
    },
    writeOptions(signer),
  );
  return submit(tx, signer);
}

export async function submitWithdraw(
  clients: KwanpassClients,
  signer: AccountSigner,
): Promise<Submitted<bigint>> {
  const tx = await clients.settlement.withdraw(
    { recipient: signer.publicKey ?? "" },
    writeOptions(signer),
  );
  return submit(tx, signer);
}

/** Move `amount` and leave the rest of the pending balance. */
export async function submitWithdrawAmount(
  clients: KwanpassClients,
  signer: AccountSigner,
  amount: bigint,
): Promise<Submitted<bigint>> {
  let tx;
  try {
    tx = await clients.settlement.withdraw_amount({ recipient: signer.publicKey ?? "", amount }, writeOptions(signer));
  } catch (error) {
    if (isMissingFunction(error)) throw new Error(WITHDRAW_AMOUNT_MISSING);
    throw error;
  }
  return submit(tx, signer);
}

export const WITHDRAW_AMOUNT_MISSING =
  "This Settlement contract predates partial withdrawals (no withdraw_amount). Use \"Withdraw all\", or point the app at the v2 contracts.";

/** Simulation error raised when a contract has no function with the requested name. */
export function isMissingFunction(error: unknown): boolean {
  const text = error instanceof Error ? error.message : String(error);
  return /non-?existent contract function|MissingValue|function not found|trying to invoke non-existent/i.test(text);
}

/**
 * Does the deployed Settlement expose withdraw_amount? Reads the contract's own
 * spec from the ledger, so the UI can hide partial withdrawals on old deployments.
 */
export async function settlementSupportsWithdrawAmount(clients: KwanpassClients): Promise<boolean> {
  try {
    const { contract } = await import("@stellar/stellar-sdk");
    const wasm = await clients.server.getContractWasmByContractId(clients.config.contracts.settlement);
    const spec = await contract.Spec.fromWasm(wasm);
    return spec.funcs().some((fn) => fn.name.toString() === "withdraw_amount");
  } catch {
    return true; // unknown: let the call try and surface WITHDRAW_AMOUNT_MISSING if needed
  }
}

export function capRemaining(entries: HistoryEntry[], nowMs = Date.now()): bigint {
  const spent = spentToday(entries, nowMs);
  return ECONOMICS.dailyCap > spent ? ECONOMICS.dailyCap - spent : 0n;
}

export async function tapEventForTx(
  clients: KwanpassClients,
  hash: string,
): Promise<{ charged: bigint; discounted: boolean; mode: number } | null> {
  const latest = await clients.server.getLatestLedger();
  const page = await clients.server.getEvents({
    startLedger: Math.max(1, latest.sequence - 40),
    filters: [{ type: "contract", contractIds: [clients.config.contracts.fareEngine] }],
    limit: 50,
  });
  for (const event of page.events) {
    if (event.txHash !== hash) continue;
    const parsed = clients.fare.parseEvent(event.topic, event.value);
    if (!parsed || parsed.name !== "Tap") continue;
    return {
      charged: parsed.data.charged ?? 0n,
      discounted: parsed.data.discounted ?? false,
      mode: parsed.data.mode,
    };
  }
  return null;
}

export function modeName(mode: number): "bus" | "train" | "unknown" {
  if (mode === MODE_BUS) return "bus";
  if (mode === MODE_TRAIN) return "train";
  return "unknown";
}

export function tripHashHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export interface TapBatchInput {
  card: bigint;
  mode: number;
  km: number;
  clientSeq: bigint;
}

export interface TapBatchOutput {
  clientSeq: bigint;
  card: bigint;
  status: number;
  charged: bigint;
  discounted: boolean;
}

export interface OnChainSplit {
  operatorBps: number;
  driverBps: number;
  unionBps: number;
  platformBps: number;
}

export interface OnChainTariff {
  base: bigint;
  perKm: bigint;
  perMinWait: bigint;
}

export interface OnChainValidator {
  operator: string;
  active: boolean;
}

export function parseLedgerTime(closeTime: string): bigint {
  if (/^\d+$/.test(closeTime)) return BigInt(closeTime);
  const ms = Date.parse(closeTime);
  if (Number.isNaN(ms)) throw new Error("The ledger time was not readable.");
  return BigInt(Math.floor(ms / 1000));
}

export async function readCfg(clients: KwanpassClients): Promise<FareCfg> {
  const tx = await clients.fare.cfg();
  return tx.result;
}

export async function readMaxBatch(clients: KwanpassClients): Promise<number> {
  const tx = await clients.fare.max_batch();
  return tx.result;
}

export async function readCardBlocked(clients: KwanpassClients, card: bigint): Promise<boolean> {
  const tx = await clients.fare.card_blocked({ card });
  return tx.result;
}

export async function readSpentToday(clients: KwanpassClients, card: bigint): Promise<bigint> {
  const tx = await clients.fare.spent_today({ card });
  return tx.result;
}

export async function readLastBus(clients: KwanpassClients, card: bigint): Promise<bigint> {
  const tx = await clients.fare.last_bus({ card });
  return tx.result;
}

export async function readValidator(clients: KwanpassClients, validator: string): Promise<OnChainValidator> {
  const tx = await clients.fare.validator({ validator });
  return { operator: tx.result.operator, active: tx.result.active };
}

export async function readSplit(clients: KwanpassClients, operator: string): Promise<OnChainSplit> {
  const tx = await clients.settlement.get_split({ operator });
  return {
    operatorBps: tx.result.operator_bps,
    driverBps: tx.result.driver_bps,
    unionBps: tx.result.union_bps,
    platformBps: tx.result.platform_bps,
  };
}

export async function readTariff(clients: KwanpassClients, version: number, mode: number): Promise<OnChainTariff> {
  const tx = await clients.taxi.get_tariff({ version, mode });
  return { base: tx.result.base, perKm: tx.result.per_km, perMinWait: tx.result.per_min_wait };
}

export async function submitSetCfg(
  clients: KwanpassClients,
  signer: AccountSigner,
  cfg: FareCfg,
): Promise<Submitted<void>> {
  const tx = await clients.fare.set_cfg({ admin: signer.publicKey ?? "", cfg }, writeOptions(signer));
  return submit(tx, signer);
}

export async function submitRegisterValidator(
  clients: KwanpassClients,
  signer: AccountSigner,
  validator: string,
  operator: string,
  active: boolean,
): Promise<Submitted<void>> {
  const tx = await clients.fare.register_validator(
    { admin: signer.publicKey ?? "", validator, operator, active },
    writeOptions(signer),
  );
  return submit(tx, signer);
}

export async function submitSetTariff(
  clients: KwanpassClients,
  signer: AccountSigner,
  version: number,
  mode: number,
  base: bigint,
  perKm: bigint,
  perMinWait: bigint,
): Promise<Submitted<void>> {
  const tx = await clients.taxi.set_tariff(
    {
      admin: signer.publicKey ?? "",
      version,
      mode,
      base,
      per_km: perKm,
      per_min_wait: perMinWait,
    },
    writeOptions(signer),
  );
  return submit(tx, signer);
}

export async function submitSetSplit(
  clients: KwanpassClients,
  signer: AccountSigner,
  operator: string,
  split: OnChainSplit,
): Promise<Submitted<void>> {
  const tx = await clients.settlement.set_split(
    {
      admin: signer.publicKey ?? "",
      operator,
      operator_bps: split.operatorBps,
      driver_bps: split.driverBps,
      union_bps: split.unionBps,
      platform_bps: split.platformBps,
    },
    writeOptions(signer),
  );
  return submit(tx, signer);
}

export async function submitTapBatch(
  clients: KwanpassClients,
  signer: AccountSigner,
  taps: TapBatchInput[],
): Promise<Submitted<TapBatchOutput[]>> {
  const tx = await clients.fare.tap_batch(
    {
      validator: signer.publicKey ?? "",
      taps: taps.map((tap) => ({
        card: tap.card,
        mode: tap.mode,
        km: tap.km,
        client_seq: tap.clientSeq,
      })),
    },
    writeOptions(signer),
  );
  const sent = await submit(tx, signer);
  const rows = sent.result.map((row) => ({
    clientSeq: row.client_seq,
    card: row.card,
    status: statusCode(row.status),
    charged: row.charged,
    discounted: row.discounted,
  }));
  return { result: rows, hash: sent.hash };
}
