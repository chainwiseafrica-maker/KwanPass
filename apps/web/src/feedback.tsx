import { useEffect, useRef, useState, type ReactNode } from "react";

export const wakeMessage = {
  balance:
    "Waking the network. The card balance is on Testnet, and the first read after a quiet period can take about a minute.",
  ledger:
    "Waking the network. Today’s figures come from Testnet, and a cold start can take about a minute.",
  payment:
    "Waiting on the network. Finish Paystack if it is still open. The first reply after a quiet period can take about a minute.",
  crediting:
    "Waiting on the network. Paystack is done. The card credits when the watcher confirms that payment, which can take about a minute.",
} as const;

export type WakeKind = keyof typeof wakeMessage;

export function WakeNotice({ show, kind = "balance" }: { show: boolean; kind?: WakeKind }) {
  if (!show) return null;
  return (
    <p className="wake" role="status" data-testid="wake-notice">
      <span className="wake-mark" aria-hidden="true" />
      <span>{wakeMessage[kind]}</span>
    </p>
  );
}

/** True once `pending` has stayed true for `delayMs`. */
export function useWake(pending: boolean, delayMs = 1200): boolean {
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!pending) {
      setShow(false);
      return;
    }
    const timer = window.setTimeout(() => setShow(true), delayMs);
    return () => window.clearTimeout(timer);
  }, [pending, delayMs]);
  return show;
}

export function useDialog(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const previously = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    ref.current?.querySelector<HTMLElement>("[data-sheet-focus]")?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        closeRef.current();
        return;
      }
      if (event.key !== "Tab" || !ref.current) return;
      const items = [...ref.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])',
      )].filter((item) => !item.hasAttribute("disabled") && item.tabIndex !== -1);
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      previously?.focus();
    };
  }, [open]);
  return ref;
}

/** Keeps one copy of `children`. While open, presents them as a dialog sheet. */
export function SheetFrame({
  open,
  onClose,
  labelledBy,
  children,
}: {
  open: boolean;
  onClose: () => void;
  labelledBy: string;
  children: ReactNode;
}) {
  const ref = useDialog(open, onClose);
  if (!open) return <>{children}</>;
  return (
    <>
      <button type="button" className="sheet-scrim" aria-label="Dismiss" onClick={onClose} />
      <div className="sheet" ref={ref} role="dialog" aria-modal="true" aria-labelledby={labelledBy}>
        {children}
        <button className="button wide" type="button" data-sheet-focus onClick={onClose}>
        Done
      </button>
    </div>
    </>
  );
}

/** A dialog that closes completely. Receipts that should stay on the page use SheetFrame. */
export function Modal({
  open,
  onClose,
  labelledBy,
  children,
}: {
  open: boolean;
  onClose: () => void;
  labelledBy: string;
  children: ReactNode;
}) {
  const ref = useDialog(open, onClose);
  if (!open) return null;
  return (
    <>
      <button type="button" className="sheet-scrim" aria-label="Dismiss" onClick={onClose} />
      <div className="sheet" ref={ref} role="dialog" aria-modal="true" aria-labelledby={labelledBy}>
        {children}
        <button className="button wide" type="button" data-sheet-focus onClick={onClose}>
          Done
        </button>
      </div>
    </>
  );
}
