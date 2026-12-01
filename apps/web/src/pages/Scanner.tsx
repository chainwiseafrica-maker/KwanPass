import { Component, useEffect, useId, useRef, useState, type ErrorInfo, type ReactNode } from "react";

const NO_CAMERA = "No camera found, or permission was denied. Type the card number instead.";

/** Keeps a camera crash inside the scanner so the page ErrorBoundary never paints. */
class ScannerBoundary extends Component<
  { children: ReactNode; onError: (message: string) => void },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo): void {
    this.props.onError(NO_CAMERA);
  }

  render(): ReactNode {
    if (this.state.failed) return null;
    return this.props.children;
  }
}

function ScannerInner({
  onResult,
  variant,
  open,
  setOpen,
  setError,
}: {
  onResult: (value: string) => void;
  variant: "primary" | "secondary";
  open: boolean;
  setOpen: (value: boolean | ((current: boolean) => boolean)) => void;
  setError: (value: string | null) => void;
}) {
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
            fail(NO_CAMERA);
            return;
          }
          const { Html5Qrcode } = await import("html5-qrcode");
          if (handle.stopped) return;
          const host = document.getElementById(regionId);
          if (!host) {
            fail(NO_CAMERA);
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
          fail(NO_CAMERA);
        }
      })();
    }, 0);
    return () => {
      handle.stopped = true;
      window.clearTimeout(boot);
      handle.scanner?.stop().catch(() => undefined);
    };
  }, [open, regionId, setError, setOpen]);

  return (
    <>
      <button
        className={variant === "primary" ? "button xl wide" : "button secondary wide"}
        type="button"
        onClick={() => {
          setError(null);
          if (open) {
            setOpen(false);
            return;
          }
          if (!navigator.mediaDevices?.getUserMedia) {
            setError(NO_CAMERA);
            return;
          }
          setOpen(true);
        }}
      >
        {open ? "Close camera" : "Scan card QR"}
      </button>
      {open ? <div id={regionId} /> : null}
    </>
  );
}

export function Scanner({ onResult, variant = "secondary" }: { onResult: (value: string) => void; variant?: "primary" | "secondary" }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [gate, setGate] = useState(0);

  return (
    <div className="stack">
      <ScannerBoundary
        key={gate}
        onError={(message) => {
          setError(message);
          setOpen(false);
          setGate((value) => value + 1);
        }}
      >
        <ScannerInner onResult={onResult} variant={variant} open={open} setOpen={setOpen} setError={setError} />
      </ScannerBoundary>
      {error ? <p className="banner bad" role="alert">{error}</p> : null}
    </div>
  );
}
