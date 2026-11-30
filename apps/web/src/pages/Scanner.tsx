import { useEffect, useRef, useState } from "react";

export function Scanner({ onResult, variant = "secondary" }: { onResult: (value: string) => void; variant?: "primary" | "secondary" }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const onResultRef = useRef(onResult);
  onResultRef.current = onResult;

  useEffect(() => {
    if (!open) return;
    const handle: { stopped: boolean; scanner: { stop: () => Promise<void> } | null } = { stopped: false, scanner: null };
    import("html5-qrcode")
      .then(({ Html5Qrcode }) => {
        if (handle.stopped) return;
        const scanner = new Html5Qrcode("qr-region", false);
        handle.scanner = scanner;
        scanner
          .start(
            { facingMode: "environment" },
            { fps: 8, qrbox: { width: 220, height: 220 } },
            (text) => {
              if (handle.stopped) return;
              handle.stopped = true;
              onResultRef.current(text);
              scanner.stop().catch(() => undefined);
              setOpen(false);
            },
            () => undefined,
          )
          .then(() => {
            if (handle.stopped) scanner.stop().catch(() => undefined);
          })
          .catch(() => {
            setError("The camera is unavailable. Type the card number instead.");
            setOpen(false);
          });
      })
      .catch(() => {
        setError("The camera is unavailable. Type the card number instead.");
        setOpen(false);
      });
    return () => {
      handle.stopped = true;
      handle.scanner?.stop().catch(() => undefined);
    };
  }, [open]);

  return (
    <div className="stack">
      <button className={variant === "primary" ? "button xl wide" : "button secondary wide"} type="button" onClick={() => { setError(null); setOpen((value) => !value); }}>
        {open ? "Close camera" : "Scan card QR"}
      </button>
      {open ? <div id="qr-region" /> : null}
      {error ? <p className="banner bad">{error}</p> : null}
    </div>
  );
}
