import { useEffect, useState } from "react";
import { FRESH_CARD_NOTICE } from "./fresh-card";

export function FreshCardBanner() {
  const [card, setCard] = useState<number | null>(null);
  const [text, setText] = useState<string | null>(null);

  useEffect(() => {
    const onNotice = (event: Event) => {
      const detail = (event as CustomEvent<string>).detail;
      const match = typeof detail === "string" ? /^using:(\d+)$/.exec(detail) : null;
      if (match) {
        setCard(Number(match[1]));
        setText(null);
        return;
      }
      if (detail) {
        setCard(null);
        setText(detail);
      }
    };
    window.addEventListener(FRESH_CARD_NOTICE, onNotice);
    return () => window.removeEventListener(FRESH_CARD_NOTICE, onNotice);
  }, []);

  function changeCard() {
    const panel = document.getElementById("switch-card");
    if (panel instanceof HTMLDetailsElement) panel.open = true;
    panel?.scrollIntoView({ block: "center" });
  }

  if (card !== null) {
    return (
      <p className="fresh-banner" role="status" data-testid="fresh-card-banner">
        <span>Using card {card} today</span>
        <a href="#switch-card" onClick={changeCard}>Change</a>
      </p>
    );
  }
  if (!text) return null;
  return (
    <p className="fresh-banner" role="status" data-testid="fresh-card-banner">
      <span>{text}</span>
    </p>
  );
}
