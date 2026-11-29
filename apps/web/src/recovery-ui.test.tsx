import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RecoveryAddressField, RefundButton } from "./recovery-field";

const noop = () => undefined;

describe("RecoveryAddressField", () => {
  it("is editable while the card is open", () => {
    const html = renderToStaticMarkup(<RecoveryAddressField value="" blocked={false} busy={false} onChange={noop} onSave={noop} />);
    expect(html).toContain('data-testid="recovery-address"');
    expect(html).not.toMatch(/data-testid="recovery-address"[^>]*disabled/);
    expect(html).toContain("Save it before the card is frozen");
    expect(html).toContain("Save recovery address");
  });
  it("is disabled with a clear message while the card is frozen", () => {
    const html = renderToStaticMarkup(<RecoveryAddressField value="GABC" blocked busy={false} onChange={noop} onSave={noop} />);
    expect(html).toContain('data-testid="recovery-blocked"');
    expect(html).toContain("cannot be changed until an operator unblocks it");
    expect(html).toContain("disabled");
  });
  it("shows a pending label and rejects a malformed address", () => {
    const pending = renderToStaticMarkup(<RecoveryAddressField value={"G".padEnd(56, "A")} blocked={false} busy onChange={noop} onSave={noop} />);
    expect(pending).toContain("Confirm with your passkey…");
    expect(pending).toContain('aria-busy="true"');
    const invalid = renderToStaticMarkup(<RecoveryAddressField value="nope" blocked={false} busy={false} onChange={noop} onSave={noop} />);
    expect(invalid).toContain('data-testid="recovery-invalid"');
    expect(invalid).toContain("disabled");
  });
});

describe("RefundButton", () => {
  it("sits ready, then shows the passkey wait", () => {
    const ready = renderToStaticMarkup(<RefundButton busy={false} disabled={false} onRefund={noop} />);
    expect(ready).toContain('data-testid="desk-refund"');
    expect(ready).toContain(">Refund<");
    const pending = renderToStaticMarkup(<RefundButton busy disabled={false} onRefund={noop} />);
    expect(pending).toContain("Confirm with your passkey…");
    expect(pending).toContain("disabled");
  });
});
