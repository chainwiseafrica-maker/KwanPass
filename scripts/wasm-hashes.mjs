// Print the wasm hash installed on each Testnet contract id and compare it
// to the wasm built in this tree. Public RPC only. No secret.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(new URL("../packages/kwanpass-clients/package.json", import.meta.url));
const { rpc } = require("@stellar/stellar-sdk");

const RPC = "https://soroban-testnet.stellar.org";
const IDS = {
  FareEngine: "CAIADCSLFLYFSWVDAXM2AYQKXUB4IVMM36KLMH3ZIKBP2ESATPBCAZMR",
  Settlement: "CBHJEFN2MZS5UMSER3JKEKSVYFPNU4F2EEFZZNLBVE7PTD3R3TG32HZ5",
  TaxiTariff: "CCH3ZV7ZXCG434JYJ45BEJTYJUE4QHCL6RYN2722JSKXP6LU7WRM5UA5",
};
const LOCAL = {
  FareEngine: "target/wasm32v1-none/release/fare_engine.wasm",
  Settlement: "target/wasm32v1-none/release/settlement.wasm",
  TaxiTariff: "target/wasm32v1-none/release/taxi_tariff.wasm",
};

const server = new rpc.Server(RPC, { allowHttp: false });
for (const [name, id] of Object.entries(IDS)) {
  const instance = await server.getContractInstance(id);
  const executable = instance.executable;
  if (executable?.type !== "contractExecutableWasm" || executable.wasmHash == null) {
    console.log(`${name} ${id}`);
    console.log(`  executable ${executable?.type ?? "missing"}`);
    continue;
  }
  const hash = String(executable.wasmHash);
  let built = "missing";
  let match = false;
  try {
    const bytes = readFileSync(LOCAL[name]);
    built = createHash("sha256").update(bytes).digest("hex");
    match = built === hash;
    console.log(`${name} ${id}`);
    console.log(`  installed ${hash}`);
    console.log(`  built     ${built} bytes ${bytes.length} match ${match}`);
  } catch (error) {
    console.log(`${name} ${id}`);
    console.log(`  installed ${hash}`);
    console.log(`  built     ${built} (${error instanceof Error ? error.message : "unread"})`);
  }
}
