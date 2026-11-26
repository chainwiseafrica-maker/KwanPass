/**
 * Fund MAX_BATCH distinct cards and simulate (then submit) one full tap_batch.
 * Prints the Soroban resource numbers from the simulation.
 */
import { readFileSync } from "node:fs";
import {
  MAX_BATCH,
  createClients,
  defaultNetwork,
  parseLedgerTime,
  signerFromSecret,
  submitTapBatch,
  submitTopUp,
  writeOptions,
} from "@kwanpass/clients";

function envValue(name: string): string {
  const file = readFileSync(new URL("../../../.env", import.meta.url), "utf8");
  for (const line of file.split("\n")) {
    if (line.startsWith(`${name}=`)) return line.slice(name.length + 1).trim();
  }
  throw new Error(`Missing ${name} in .env`);
}

const clients = createClients(defaultNetwork);
const pool = signerFromSecret(envValue("POOL_SECRET"), defaultNetwork.networkPassphrase);
const validator = signerFromSecret(envValue("VALIDATOR_SECRET"), defaultNetwork.networkPassphrase);
const firstCard = 8_001n;

for (let index = 0; index < MAX_BATCH; index += 1) {
  const card = firstCard + BigInt(index);
  const sent = await submitTopUp(clients, pool, card, 60_000_000n);
  console.log("topup", card.toString(), sent.hash);
}

const taps = Array.from({ length: MAX_BATCH }, (_, index) => ({
  card: firstCard + BigInt(index),
  mode: 1,
  km: 1,
  clientSeq: BigInt(index + 1),
}));

const assembled = await clients.fare.tap_batch(
  {
    validator: validator.publicKey ?? "",
    taps: taps.map((tap) => ({
      card: tap.card,
      mode: tap.mode,
      km: tap.km,
      client_seq: tap.clientSeq,
    })),
  },
  writeOptions(validator),
);
const simulation = await assembled.simulate();
const resources = simulation.simulationData.transactionData.resources;
const footprint = resources.footprint;
console.log("SIMULATION_OK", JSON.stringify({
  instructions: resources.instructions,
  diskReadBytes: resources.diskReadBytes,
  writeBytes: resources.writeBytes,
  readOnly: footprint.readOnly.length,
  readWrite: footprint.readWrite.length,
  footprint: footprint.readOnly.length + footprint.readWrite.length,
  resourceFee: simulation.simulationData.transactionData.resourceFee.toString(),
}));

const latest = await clients.server.getLatestLedger();
console.log("ledger", latest.sequence, parseLedgerTime(latest.closeTime).toString());

const sent = await submitTapBatch(clients, validator, taps);
console.log("BATCH_TX", sent.hash);
console.log("BATCH_OK", sent.result.filter((row) => row.status === 0).length, "of", sent.result.length);
