// Back-office: enrol a validator phone's device key.
//  1. create its Stellar account at the 1 XLM base reserve (a G-address can only
//     authorize Soroban calls once its account exists; it never spends XLM, fees are sponsored)
//  2. FareEngine.register_validator(admin, device, operator, true), signed by the admin
//     key and fee-sponsored through the relay (OpenZeppelin Channels)
//   ENV_FILES=.../gateway.env,.../channels.env tsx scripts/register-device.ts <G...device> <G...operator>
import { Horizon, Keypair, Networks, Operation, TransactionBuilder, nativeToScVal } from "@stellar/stellar-sdk";
import { keypairAuthSigner, prepareSponsoredCall, signSponsoredCall } from "@kwanpass/clients";
import { channelsSubmitter } from "../src/channels.js";
import { loadEnv, required } from "../src/env.js";

const [device, operator] = process.argv.slice(2);
const env = loadEnv();
const admin = Keypair.fromSecret(required(env, "ADMIN_SECRET"));
const horizon = new Horizon.Server(env.HORIZON_URL ?? "https://horizon-testnet.stellar.org");
const exists = await horizon.loadAccount(device).then(() => true, () => false);
if (!exists) {
  const src = await horizon.loadAccount(admin.publicKey());
  const tx = new TransactionBuilder(src, { fee: "1000", networkPassphrase: Networks.TESTNET })
    .addOperation(Operation.createAccount({ destination: device, startingBalance: "1" }))
    .setTimeout(60)
    .build();
  tx.sign(admin);
  console.log("account created:", (await horizon.submitTransaction(tx)).hash);
}
const call = await prepareSponsoredCall({
  rpcUrl: env.RPC_URL ?? "https://soroban-testnet.stellar.org",
  networkPassphrase: Networks.TESTNET,
  simSource: required(env, "SIM_SOURCE"),
  contractId: required(env, "FARE_ENGINE"),
  method: "register_validator",
  args: [admin.publicKey(), device, operator].map((a) => nativeToScVal(a, { type: "address" })).concat([nativeToScVal(true)]),
});
const auth = await signSponsoredCall(call, { [admin.publicKey()]: keypairAuthSigner(required(env, "ADMIN_SECRET"), Networks.TESTNET) });
const res = await channelsSubmitter(required(env, "CHANNELS_BASE_URL"), required(env, "CHANNELS_API_KEY")).submit(call.func, auth);
console.log("register_validator:", res.hash);
