import assert from "node:assert/strict";
import test from "node:test";
import { mismatches, readmeFromRepo, readmeIds } from "./check-live-ids.mjs";

const V1_FARE_ENGINE = "CCRSTOEDX45A7734HKE7IDX3JQRVZ6KOMAPFI42J4OLI5JOTO24STAZW";
const README_FARE_ENGINE = "CAIADCSLFLYFSWVDAXM2AYQKXUB4IVMM36KLMH3ZIKBP2ESATPBCAZMR";

const canonical = {
  kghsSac: "CBPEHOG3JMYMP62SQIZCBCYOOWELHXAQT2KU34ORNLBIDAAZCZKIS2QE",
  settlement: "CBHJEFN2MZS5UMSER3JKEKSVYFPNU4F2EEFZZNLBVE7PTD3R3TG32HZ5",
  fareEngine: README_FARE_ENGINE,
  taxiTariff: "CCH3ZV7ZXCG434JYJ45BEJTYJUE4QHCL6RYN2722JSKXP6LU7WRM5UA5",
};

test("v1 fare engine id is a mismatch", () => {
  const live = { ...canonical, fareEngine: V1_FARE_ENGINE };
  const found = mismatches(live, canonical);
  assert.equal(found.length, 1);
  assert.equal(found[0].key, "fareEngine");
  assert.equal(found[0].actual, V1_FARE_ENGINE);
  assert.equal(found[0].expected, README_FARE_ENGINE);
});

test("readme fare engine id matches", () => {
  assert.deepEqual(mismatches(canonical, canonical), []);
});

test("readme parser keeps the canonical table and ignores earlier deployments", () => {
  const ids = readmeFromRepo();
  assert.equal(ids.fareEngine, README_FARE_ENGINE);
  assert.notEqual(ids.fareEngine, V1_FARE_ENGINE);
  assert.equal(ids.kghsSac, canonical.kghsSac);
  assert.equal(ids.settlement, canonical.settlement);
  assert.equal(ids.taxiTariff, canonical.taxiTariff);
});

test("a swapped id inside the canonical section is what the parser returns", () => {
  const markdown = `## Canonical Testnet\n| Contract | Id |\n|---|---|\n| FareEngine | [${V1_FARE_ENGINE}](https://example.test)\n### Previous deployment\n| FareEngine | [${README_FARE_ENGINE}](https://example.test)\n`;
  assert.equal(readmeIds(markdown).fareEngine, V1_FARE_ENGINE);
});
