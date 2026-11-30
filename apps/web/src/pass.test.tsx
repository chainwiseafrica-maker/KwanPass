import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PassFace } from "./PassFace";
import { SHOWCASE, maskCardNumber, parseCardTier } from "./pass";
import { contrastRatio, palette } from "./tokens";

describe("card face", () => {
  it("masks the number and defaults an unknown tier to silver", () => {
    expect(maskCardNumber("10014821")).toBe("•••• 4821");
    expect(maskCardNumber("19")).toBe("•••• 0019");
    expect(parseCardTier(null)).toBe("silver");
    expect(parseCardTier("platinum")).toBe("platinum");
    expect(parseCardTier("bronze")).toBe("silver");
  });

  it("prints a name, a balance, a tier, and a masked number", () => {
    const html = renderToStaticMarkup(
      <PassFace tier="platinum" name="Ama Mensah" balance="86.40" last4="4821" />,
    );
    expect(html).toContain("Ama Mensah");
    expect(html).toContain("86.40");
    expect(html).toContain("GHS");
    expect(html).toContain("Platinum");
    expect(html).toContain("•••• 4821");
    expect(html).toContain('data-tier="platinum"');
    expect(html).not.toContain("example");
    expect(html).not.toContain("sample");
    expect(html).not.toContain("demo");
  });

  it("keeps each tier's ink at WCAG AA on the metal", () => {
    const pairs: Array<[string, string]> = [
      [palette.tierGoldInk, palette.tierGold],
      [palette.tierSilverInk, palette.tierSilver],
      [palette.tierPlatinumInk, palette.tierPlatinum],
    ];
    for (const [ink, metal] of pairs) {
      expect(contrastRatio(ink, metal)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("puts Ama Mensah and 86.40 on the front of the showcase", () => {
    const front = SHOWCASE[SHOWCASE.length - 1];
    expect(front).toEqual({ tier: "platinum", name: "Ama Mensah", balance: "86.40", last4: "4821" });
  });
});
