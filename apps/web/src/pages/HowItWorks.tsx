import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useDialog } from "../feedback";

export const HOW_STEPS = [
  ["01", "Get a card", "A passkey on this phone. There is no seed phrase to write down."],
  ["02", "Add money", "Mobile money or a card. The money lands on your card."],
  ["03", "Tap to ride", "Bus, train, or taxi. Every charge has a receipt."],
] as const;

export function HowItWorksOverlay({
  open,
  onClose,
  startHref,
}: {
  open: boolean;
  onClose: () => void;
  startHref: string;
}) {
  const [step, setStep] = useState(0);
  const ref = useDialog(open, onClose);

  useEffect(() => {
    if (open) setStep(0);
  }, [open]);

  if (!open) return null;

  const [index, title, copy] = HOW_STEPS[step];
  const last = step === HOW_STEPS.length - 1;

  return (
    <>
      <button type="button" className="sheet-scrim how-scrim" aria-label="Dismiss" onClick={onClose} />
      <div
        className="how-overlay"
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby="how-title"
        data-testid="how-overlay"
      >
        <div className="how-overlay-head">
          <p className="eyebrow">How it works</p>
          <button type="button" className="icon-button" data-sheet-focus aria-label="Close" onClick={onClose}>
            ×
          </button>
        </div>
        <div className="how-slide" key={index} data-testid="how-slide">
          <em>{index}</em>
          <h2 id="how-title">{title}</h2>
          <p>{copy}</p>
        </div>
        <div className="how-dots" role="tablist" aria-label="Steps">
          {HOW_STEPS.map(([dot], i) => (
            <button
              key={dot}
              type="button"
              role="tab"
              aria-selected={i === step}
              aria-label={`Step ${dot}`}
              className={i === step ? "is-current" : undefined}
              onClick={() => setStep(i)}
            />
          ))}
        </div>
        <p className="how-note">The phone does not set the price. A receipt for every charge opens on Stellar Expert.</p>
        <div className="how-actions">
          {last ? (
            <Link className="button xl wide" to={startHref} onClick={onClose}>
              Get your card
            </Link>
          ) : (
            <button className="button xl wide" type="button" onClick={() => setStep((s) => s + 1)}>
              Next
            </button>
          )}
          {step > 0 ? (
            <button className="link-button" type="button" onClick={() => setStep((s) => s - 1)}>
              Back
            </button>
          ) : null}
        </div>
      </div>
    </>
  );
}
