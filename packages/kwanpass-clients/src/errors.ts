const HUMAN: Record<string, string> = {
  CardBlocked: "This card is blocked. Unblock it before it can pay.",
  InsufficientBalance: "This card does not have enough KGHS for that fare.",
  CapReached: "This card has reached its daily fare cap.",
  NotRegistered: "This validator is not registered.",
  InactiveValidator: "This validator is not active.",
  Unauthorized: "That account is not allowed to do this.",
  BatchTooLarge: "That sync batch is too large. Sync fewer taps.",
  Replay: "This trip was already paid.",
  NothingToWithdraw: "There is no pending balance to withdraw.",
  UnknownTariff: "The taxi tariff is not set.",
  InvalidAmount: "The amount has to be greater than zero.",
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
