// Compare the live qns7 contract ids with the README Canonical Testnet table.
// Offline fixture tests import the functions. The network fetch runs only as a script.
import { readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const LIVE_URL = "https://kwanpass-web-stellar-qns7.onrender.com/kwanpass.staging.json";

const KEYS = ["kghsSac", "settlement", "fareEngine", "taxiTariff"];

const LABELS = {
  "KGHS SAC": "kghsSac",
  Settlement: "settlement",
  FareEngine: "fareEngine",
  TaxiTariff: "taxiTariff",
};

export function readmeIds(markdown) {
  const section = markdown.split("## Canonical Testnet")[1]?.split("\n### ")[0] ?? "";
  const ids = {};
  for (const line of section.split("\n")) {
    const match = line.match(/^\| ([^|]+?) \| \[?(C[A-Z2-7]{55})/);
    if (!match) continue;
    const key = LABELS[match[1].trim()];
    if (key) ids[key] = match[2];
  }
  return ids;
}

export function contractIds(json) {
  const contracts = json?.contracts ?? {};
  return Object.fromEntries(KEYS.map((key) => [key, contracts[key] ?? null]));
}

/** Returns one entry per key whose id is not the expected id. An empty list is a match. */
export function mismatches(actual, expected) {
  const found = [];
  for (const key of KEYS) {
    if (actual?.[key] !== expected?.[key]) {
      found.push({ key, actual: actual?.[key] ?? null, expected: expected?.[key] ?? null });
    }
  }
  return found;
}

export function report(found) {
  if (found.length === 0) return "contract ids match";
  return found.map((row) => `${row.key}: got ${row.actual} want ${row.expected}`).join("\n");
}

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

export function readmeFromRepo(repoRoot = root) {
  return readmeIds(readFileSync(path.join(repoRoot, "README.md"), "utf8"));
}

export function committedStagingIds(repoRoot = root) {
  const json = JSON.parse(readFileSync(path.join(repoRoot, "apps/web/public/kwanpass.staging.json"), "utf8"));
  return contractIds(json);
}

async function main() {
  const expected = readmeFromRepo();
  if (KEYS.some((key) => !expected[key])) {
    console.error("README Canonical Testnet table is missing a contract id.");
    process.exit(1);
  }
  const committed = committedStagingIds();
  const committedDiff = mismatches(committed, expected);
  if (committedDiff.length > 0) {
    console.error("apps/web/public/kwanpass.staging.json disagrees with the README table. The file wins. Do not edit either to force a pass.");
    console.error(report(committedDiff));
    process.exit(1);
  }
  const response = await fetch(LIVE_URL);
  if (!response.ok) {
    console.error(`live config ${response.status} ${LIVE_URL}`);
    process.exit(1);
  }
  const live = contractIds(await response.json());
  const liveDiff = mismatches(live, expected);
  if (liveDiff.length > 0) {
    console.error(report(liveDiff));
    process.exit(1);
  }
  console.log(report(liveDiff));
  for (const key of KEYS) console.log(`${key} ${live[key]}`);
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
}
