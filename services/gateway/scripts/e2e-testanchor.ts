// Wallet-side compatibility check against SDF's reference anchor (testanchor.stellar.org):
// SEP-1 discovery, SEP-10 challenge verification + token, SEP-24 /info and interactive deposit start.
//   WALLET_SECRET=... tsx scripts/e2e-testanchor.ts [assetCode]
import { Keypair } from "@stellar/stellar-sdk";
import { discoverAnchor, getSep24Transaction, sep10Token, sep24Info, startInteractiveDeposit } from "../src/sep24.js";

const asset = process.argv[2] ?? "SRT";
const kp = Keypair.fromSecret(process.env.WALLET_SECRET!);
const anchor = await discoverAnchor("testanchor.stellar.org");
console.log("SEP-1", { webAuth: anchor.webAuthEndpoint, sep24: anchor.transferServer, signingKey: anchor.signingKey });
const token = await sep10Token(anchor, kp);
console.log("SEP-10 token ok", token.slice(0, 16) + "…");
const info = await sep24Info(anchor);
console.log("SEP-24 info deposit assets", Object.keys((info.deposit as object) ?? {}));
const start = await startInteractiveDeposit(anchor, token, { assetCode: asset, account: kp.publicKey(), amount: "5", memo: "5002", memoType: "id" });
console.log("SEP-24 deposit", { id: start.id, url: start.url.slice(0, 60) + "…" });
const tx = await getSep24Transaction(anchor, token, start.id);
console.log("SEP-24 status", { status: tx.status, kind: tx.kind });
