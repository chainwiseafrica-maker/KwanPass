/** Paystack test checkout, shown only on the step that takes payment. */
export function TestPaymentNote() {
  return (
    <details className="fold test-pay" open data-testid="test-payment">
      <summary>Paystack test payment</summary>
      <p className="test-mode">Paystack test mode fills this in for you. No real cedis move.</p>
      <p>
        On the Paystack page use MoMo <strong translate="no">055 123 4987</strong> (approves itself) or card{" "}
        <strong translate="no">4084 0840 8408 4081</strong>, any future expiry, CVV 408.
      </p>
    </details>
  );
}
