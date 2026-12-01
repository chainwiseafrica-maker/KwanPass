import { Component, useEffect, useId, useRef, useState, type ErrorInfo, type ReactNode } from "react";

/** R5-7: camera failures must not crash the page. */
class CameraBoundary extends Component<{ children: ReactNode; onError: (message: string) => void }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo): void {
    this.props.onError("No camera found. Type the card number instead.");
  }

  render(): ReactNode {
    if (this.state.failed) return null;
    return this.props.children;
  }
}

export function Scanner({ onResult, variant = "secondary" }: { onResult: (value: string) => void; variant?: "primary" | "secondary" }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const onResultRef = useRef(onResult);
  onResultRef.current = onResult;
  const regionId = `qr-region-${useId().replace(/:/g, "")}`;

  useEffect(() => {
    if (!open) return;
    const handle: { stopped: boolean; scanner: { stop: () => Promise<void> } | null } = { stopped: false, scanner: null };
    const fail = (message: string) => {
      if (handle.stopped) return;
      handle.stopped = true;
      setError(message);
      setOpen(false);
    };
    const boot = window.setTimeout(() => {
      void (async () => {
        try {
          if (!navigator.mediaDevices?.getUserMedia) {
            fail("No camera found. Type the card number instead.");
            return;
          }
          const { Html5Qrcode } = await import("html5-qrcode");
          if (handle.stopped) return;
          const host = document.getElementById(regionId);
          if (!host) {
            fail("No camera found. Type the card number instead.");
            return;
          }
          const scanner = new Html5Qrcode(regionId, false);
          handle.scanner = scanner;
          await scanner.start(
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
          );
          if (handle.stopped) scanner.stop().catch(() => undefined);
        } catch {
          fail("No camera found. Type the card number instead.");
        }
      })();
    }, 0);
    return () => {
      handle.stopped = true;
      window.clearTimeout(boot);
      handle.scanner?.stop().catch(() => undefined);
    };
  }, [open, regionId]);

  return (
    <div className="stack">
      <button className={variant === "primary" ? "button xl wide" : "button secondary wide"} type="button" onClick={() => { setError(null); setOpen((value) => !value); }}>
        {open ? "Close camera" : "Scan card QR"}
      </button>
      <CameraBoundary onError={(message) => { setError(message); setOpen(false); }}>
        {open ? <div id={regionId} /> : null}
      </CameraBoundary>
      {error ? <p className="banner bad" role="alert">{error}</p> : null}
    </div>
  );
}
