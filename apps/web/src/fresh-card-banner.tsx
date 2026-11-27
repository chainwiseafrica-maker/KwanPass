import { useEffect, useState } from "react";
import { FRESH_CARD_NOTICE } from "./fresh-card";

export function FreshCardBanner() {
  const [text, setText] = useState<string | null>(null);

  useEffect(() => {
    const onNotice = (event: Event) => {
      const detail = (event as CustomEvent<string>).detail;
      if (detail) setText(detail);
    };
    window.addEventListener(FRESH_CARD_NOTICE, onNotice);
    return () => window.removeEventListener(FRESH_CARD_NOTICE, onNotice);
  }, []);

  if (!text) return null;
  return (
    <p className="banner toast warn fresh-banner" role="status" data-testid="fresh-card-banner">
      <span className="toast-mark" aria-hidden="true">i</span>
      <span>{text}</span>
    </p>
  );
}
