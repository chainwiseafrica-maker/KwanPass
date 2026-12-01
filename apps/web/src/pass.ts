export const CARD_TIERS = ["gold", "silver", "platinum"] as const;
export type CardTier = (typeof CARD_TIERS)[number];

/** Marketing faces. Platinum is the one in front. */
export const SHOWCASE: ReadonlyArray<{ tier: CardTier; name: string; balance: string; last4: string }> = [
  { tier: "gold", name: "Kojo Ansah", balance: "128.15", last4: "1904" },
  { tier: "silver", name: "Abena Owusu", balance: "54.20", last4: "7730" },
  { tier: "platinum", name: "Ama Mensah", balance: "86.40", last4: "4821" },
];

export function parseCardTier(value: string | null | undefined): CardTier {
  if (value === "gold" || value === "silver" || value === "platinum") return value;
  return "silver";
}

export function tierLabel(tier: CardTier): string {
  if (tier === "gold") return "Gold";
  if (tier === "platinum") return "Platinum";
  return "Silver";
}

/** Last four digits, for the face. The full card number stays off the metal. */
export function maskCardNumber(card: string): string {
  const digits = card.replace(/\D/g, "");
  const last = (digits.slice(-4) || "0000").padStart(4, "0");
  return `•••• ${last}`;
}
