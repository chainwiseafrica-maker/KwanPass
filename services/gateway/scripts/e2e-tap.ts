// E2E: a validator device signs only its own auth entry for tap_seq; the relay
// (OpenZeppelin Channels) pays the fee. Usage:
//   VALIDATOR_SECRET=... tsx scripts/e2e-tap.ts <fareEngine> <card> <mode> <seq> [relayUrl] [simSource]
import { Keypair, nativeToScVal, scValToNative } from "@stellar/stellar-sdk";
import { keypairAuthSigner, sponsoredInvoke } from "@kwanpass/clients";

const [fare, card, mode, seq, relay = "http://127.0.0.1:8795/api/relay", sim = process.env.SIM_SOURCE] = process.argv.slice(2);
const secret = process.env.VALIDATOR_SECRET!;
const kp = Keypair.fromSecret(secret);
const passphrase = "Test SDF Network ; September 2015";
const res = await sponsoredInvoke({
  rpcUrl: "https://soroban-testnet.stellar.org",
  networkPassphrase: passphrase,
  simSource: sim!,
  relayUrl: relay,
  contractId: fare,
  method: "tap_seq",
  args: [
    nativeToScVal(kp.publicKey(), { type: "address" }),
    nativeToScVal(BigInt(card), { type: "u64" }),
    nativeToScVal(Number(mode), { type: "u32" }),
    nativeToScVal(0, { type: "u32" }),
    nativeToScVal(BigInt(seq), { type: "u64" }),
  ],
  signers: { [kp.publicKey()]: keypairAuthSigner(secret, passphrase) },
});
console.log(JSON.stringify({ hash: res.hash, status: res.status, result: res.retval ? scValToNative(res.retval) : null }, (_k, v) => (typeof v === "bigint" ? v.toString() : v)));
