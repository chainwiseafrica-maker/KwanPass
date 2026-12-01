const HUMAN: Record<string, string> = {
  CardBlocked: "Card blocked",
  InsufficientBalance: "Low balance",
  CapReached: "Daily cap reached",
  NotRegistered: "This phone isn't a registered validator. Use Register this phone on the Validate page.",
  InactiveValidator: "This validator was switched off by an operator.",
  Unauthorized: "That account is not allowed to do this.",
  BatchTooLarge: "That sync batch is too large. Sync fewer taps.",
  Replay: "This trip was already paid.",
  NothingToWithdraw: "There is no pending balance to withdraw.",
  UnknownTariff: "The taxi tariff is not set.",
  InvalidAmount: "The amount has to be greater than zero.",
  UnknownMode: "That mode is not bus or train.",
};

const FARE: Record<number, string> = {
  1: "Unauthorized",
  2: "InvalidAmount",
  3: "CardBlocked",
  4: "CapReached",
  5: "InsufficientBalance",
  6: "UnknownMode",
  9: "NotRegistered",
  10: "InactiveValidator",
  11: "BatchTooLarge",
};

const TAXI: Record<number, string> = {
  1: "Unauthorized",
  2: "UnknownTariff",
  3: "Replay",
  4: "InvalidAmount",
};

const SETTLEMENT: Record<number, string> = {
  1: "Unauthorized",
  2: "InvalidAmount",
  5: "NothingToWithdraw",
  6: "Replay",
};

export type ErrorScope = "fare" | "taxi" | "settlement" | "payment";

function mapFor(scope: ErrorScope): Record<number, string> {
  if (scope === "fare") return FARE;
  if (scope === "taxi") return TAXI;
  if (scope === "settlement") return SETTLEMENT;
  return { ...TAXI, ...SETTLEMENT, ...FARE };
}

export function explainError(error: unknown, scope: ErrorScope = "payment"): string {
  const raw = error instanceof Error ? error.message : String(error);
  if (/Error\(Auth, InvalidAction\)/.test(raw)) return "This phone's device account isn't set up on Stellar yet. Use Register this phone on the Validate page.";
  if (/Error\(Auth,\s*ExistingValue\)/.test(raw) || /Tap could not be confirmed/.test(raw)) {
    return "Tap could not be confirmed. Check the receipt or try again.";
  }
  if (/Failed to fetch|ERR_CONNECTION|network|ECONNRESET|timed out/i.test(raw) && scope === "fare") {
    return "Tap could not be confirmed. Check the receipt or try again.";
  }
  if (/Account not found:\s*G[A-Z0-9]+/i.test(raw)) {
    return "This phone is offline or the relay is unreachable. Tick Work offline to queue taps, or go online and try again.";
  }
  for (const [name, human] of Object.entries(HUMAN)) {
    if (raw.includes(name)) return human;
  }
  const match = /Error\(Contract, #(\d+)\)/.exec(raw);
  if (match) {
    const name = mapFor(scope)[Number(match[1])];
    if (name && HUMAN[name]) return HUMAN[name];
  }
  const compact = raw.replace(/\s+/g, " ").trim();
  if (compact.length === 0) return "The transaction was rejected.";
  return compact.length > 280 ? `${compact.slice(0, 277)}...` : compact;
}
