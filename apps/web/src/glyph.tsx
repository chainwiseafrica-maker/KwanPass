import { ArrowDownToLine, ArrowUpFromLine, Banknote, BusFront, CarTaxiFront, TrainFront, type LucideIcon } from "lucide-react";

export type GlyphKind = "bus" | "train" | "taxi" | "topup" | "settle" | "withdraw";

const marks: Record<GlyphKind, LucideIcon> = {
  bus: BusFront,
  train: TrainFront,
  taxi: CarTaxiFront,
  topup: ArrowUpFromLine,
  settle: Banknote,
  withdraw: ArrowDownToLine,
};

export function Glyph({ kind }: { kind: GlyphKind }) {
  const Mark = marks[kind];
  return (
    <span className={`glyph glyph-${kind}`} aria-hidden="true">
      <Mark size={22} strokeWidth={1.9} absoluteStrokeWidth />
    </span>
  );
}
