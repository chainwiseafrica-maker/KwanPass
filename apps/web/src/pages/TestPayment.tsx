/** Paystack test checkout, shown only on the step that takes payment. */
export function TestPaymentNote() {
  return (
    <details className="fold test-pay" open data-testid="test-payment">
      <summary>Test payment details</summary>
      <p className="test-mode">Test mode only. No real money moves.</p>
      <p>
        Use Paystack test MoMo <strong translate="no">055 123 4987</strong> or test card{" "}
        <strong translate="no">4084 0840 8408 4081</strong>, any future expiry, CVV 408.
      </p>
    </details>
  );
}
