import type { AssembledTransaction } from "@stellar/stellar-sdk/contract";
import type { AccountSigner, KwanpassClients } from "./clients.js";
import { writeOptions } from "./clients.js";
import { ECONOMICS, MODE_BUS, MODE_TRAIN } from "./fare.js";
import type { HistoryEntry } from "./history.js";
import { spentToday } from "./history.js";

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
): Promise<Submitted<void>> {
  const tx = await clients.fare.top_up(
    { admin_or_relayer: signer.publicKey ?? "", card, amount },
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
): Promise<Submitted<bigint>> {
  const tx = await clients.fare.tap(
    { validator: signer.publicKey ?? "", card, mode, km },
    writeOptions(signer),
  );
  return submit(tx, signer);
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
