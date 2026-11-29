import { isRecoveryAddress } from "./recovery";

export function RecoveryAddressField({
  value,
  blocked,
  busy,
  locked = false,
  onChange,
  onSave,
}: {
  value: string;
  blocked: boolean;
  busy: boolean;
  locked?: boolean;
  onChange: (value: string) => void;
  onSave: () => void;
}) {
  const invalid = value.trim() !== "" && !isRecoveryAddress(value);
  const held = blocked || busy || locked;
  return (
    <>
      <label>
        Recovery address
        <input
          value={value}
          onChange={(event) => onChange(event.target.value.trim())}
          disabled={held}
          spellCheck={false}
          autoComplete="off"
          placeholder="G… or C…"
          data-testid="recovery-address"
          aria-invalid={invalid}
        />
      </label>
      {blocked ? (
        <p className="hint" data-testid="recovery-blocked">
          This card is frozen. The recovery address cannot be changed until an operator unblocks it.
        </p>
      ) : (
        <p className="hint">Ops can refund this card only to this address. Save it before the card is frozen.</p>
      )}
      {invalid ? (
        <p className="hint" role="alert" data-testid="recovery-invalid">
          Enter a Stellar account (G…) or contract (C…) address.
        </p>
      ) : null}
      <button
        className={`button secondary wide${busy ? " is-sending" : ""}`}
        type="button"
        data-testid="save-recovery"
        disabled={held || value.trim() === "" || invalid}
        aria-busy={busy}
        onClick={onSave}
      >
        {busy ? "Confirm with your passkey…" : "Save recovery address"}
      </button>
    </>
  );
}

export function RefundButton({ busy, disabled, onRefund }: { busy: boolean; disabled: boolean; onRefund: () => void }) {
  return (
    <button
      className={`button secondary grow${busy ? " is-sending" : ""}`}
      type="button"
      data-testid="desk-refund"
      disabled={disabled || busy}
      aria-busy={busy}
      onClick={onRefund}
    >
      {busy ? "Confirm with your passkey…" : "Refund"}
    </button>
  );
}
