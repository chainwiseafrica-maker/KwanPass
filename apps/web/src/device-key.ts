/**
 * A validator device's own Stellar key. It never leaves the phone and holds no
 * XLM: it only signs its tap_seq auth entries; the KwanPass relay (OpenZeppelin
 * Channels) pays fees. The back office registers its address with
 * FareEngine.register_validator, and can deactivate a lost device.
 */
import type { AuthSigner } from "@kwanpass/clients";

const KEY = "kwanpass.device.v1";
const SEQ = "kwanpass.device.seq.v1";

export interface DeviceKey {
  address: string;
  sign: AuthSigner;
}

async function sdk() {
  return import("@stellar/stellar-sdk");
}

export async function loadOrCreateDeviceKey(passphrase: string): Promise<DeviceKey> {
  const { Keypair, authorizeEntry } = await sdk();
  let secret = localStorage.getItem(KEY);
  if (!secret) {
    secret = Keypair.random().secret();
    localStorage.setItem(KEY, secret);
  }
  const kp = Keypair.fromSecret(secret);
  return { address: kp.publicKey(), sign: (entry, until) => authorizeEntry(entry, kp, until, passphrase) };
}

/** Monotonic per-device idempotency key: never reused, survives reloads. */
export function nextDeviceSeq(): bigint {
  const last = BigInt(localStorage.getItem(SEQ) ?? "0");
  const now = BigInt(Date.now()) * 1000n;
  const next = now > last ? now : last + 1n;
  localStorage.setItem(SEQ, next.toString());
  return next;
}
