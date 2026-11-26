import { createHash } from "node:crypto";
import { formatGhs } from "@kwanpass/clients";
import type { PaymentRow } from "./store.js";

const TEST_PANS = new Set(["4242424242424242", "4084084084084081", "5531886652142950"]);

export function testCardToken(paymentRef: string, pan: string): string {
  const digest = createHash("sha256").update(`${paymentRef}:${pan}`).digest("hex").slice(0, 16);
  return `tok_test_${digest}`;
}

export function validTestPan(pan: string): boolean {
  return TEST_PANS.has(pan.replace(/\s+/g, ""));
}

export function validExpiry(value: string): boolean {
  return /^(0[1-9]|1[0-2])\/\d{2}$/.test(value.trim());
}

export function validCvv(value: string): boolean {
  return /^\d{3}$/.test(value.trim());
}

export function validMomoPhone(value: string): boolean {
  return /^0(24|53|54|55|59)\d{7}$/.test(value.trim());
}

function esc(value: string): string {
  return value.replace(/[&<>"']/g, (char) => {
    const map: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
    return map[char] ?? char;
  });
}

export function sandboxPage(row: PaymentRow, notice: string | null, token: string | null): string {
  const amount = formatGhs(BigInt(row.amount));
  const ref = esc(row.payment_ref);
  const done = row.status === "credited";
  const failed = row.status === "failed";
  const body = done
    ? `<p class="ok">Payment approved. You can return to KwanPass.</p><p>Reference ${ref}</p>${row.tx_hash ? `<p>Transaction ${esc(row.tx_hash)}</p>` : ""}`
    : failed
      ? `<p class="bad">This payment was declined.</p>`
      : row.method === "momo"
        ? momoForm(row, notice)
        : cardForm(row, notice, token);
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>KwanPass sandbox checkout</title>
  <style>
    body { margin: 0; font-family: "Segoe UI", sans-serif; background: #f6f3ea; color: #10241b; }
    header { background: #ffcc00; color: #111; padding: 14px 16px; }
    header strong { display: block; font-size: 1.3rem; }
    .flag { display: inline-block; margin-top: 6px; background: #111; color: #ffcc00; font-weight: 800; letter-spacing: 0.06em; border-radius: 999px; padding: 4px 10px; font-size: 0.78rem; }
    main { padding: 16px; display: grid; gap: 12px; }
    form, .card { background: #fff; border-radius: 16px; padding: 16px; display: grid; gap: 10px; }
    label { display: grid; gap: 4px; font-weight: 700; }
    input { min-height: 48px; border-radius: 12px; border: 2px solid #d7d0c2; padding: 0 12px; font-size: 16px; }
    button { min-height: 48px; border: 0; border-radius: 12px; background: #111; color: #ffcc00; font-weight: 800; font-size: 1rem; }
    .note, .bad { color: #7a1524; margin: 0; }
    .ok { color: #0c5c34; font-weight: 700; }
    .meta { color: #3d5248; font-size: 0.92rem; }
  </style>
</head>
<body>
  <header>
    <strong>${row.method === "momo" ? "MTN MoMo" : "Card"} sandbox</strong>
    <span class="flag">SANDBOX / TEST</span>
  </header>
  <main>
    <p class="meta">KwanPass test checkout for ${esc(amount)} KGHS. This page does not charge a real wallet or a real MoMo account.</p>
    ${body}
  </main>
  ${done ? `<script>parent.postMessage({ source: "kwanpass-sandbox", payment_ref: ${JSON.stringify(row.payment_ref)}, status: "submitted" }, location.origin);</script>` : ""}
</body>
</html>`;
}

function momoForm(row: PaymentRow, notice: string | null): string {
  return `<form method="post" action="/sandbox/pay/${esc(row.payment_ref)}">
    <input type="hidden" name="action" value="approve">
    <p>Approve a test MoMo prompt. Use an MTN-style number such as 0244123456.</p>
    ${notice ? `<p class="bad">${esc(notice)}</p>` : ""}
    <label>Phone<input name="phone" inputmode="tel" autocomplete="tel" value="0244123456" data-testid="sandbox-phone" required></label>
    <button type="submit" data-testid="sandbox-approve">Approve</button>
  </form>`;
}

function cardForm(row: PaymentRow, notice: string | null, token: string | null): string {
  if (token) {
    return `<form method="post" action="/sandbox/pay/${esc(row.payment_ref)}" class="card">
      <input type="hidden" name="action" value="approve">
      <input type="hidden" name="token" value="${esc(token)}">
      <p>Test token created. Approving it confirms the payment.</p>
      <p data-testid="sandbox-token"><strong>${esc(token)}</strong></p>
      ${notice ? `<p class="bad">${esc(notice)}</p>` : ""}
      <button type="submit" data-testid="sandbox-approve">Approve charge</button>
    </form>`;
  }
  return `<form method="post" action="/sandbox/pay/${esc(row.payment_ref)}">
    <input type="hidden" name="action" value="tokenize">
    <p>Use test card 4242 4242 4242 4242, any future month, and any 3-digit code.</p>
    ${notice ? `<p class="bad">${esc(notice)}</p>` : ""}
    <label>Card number<input name="pan" inputmode="numeric" autocomplete="off" placeholder="4242424242424242" data-testid="sandbox-pan" required></label>
    <label>Expiry<input name="expiry" placeholder="12/30" data-testid="sandbox-expiry" required></label>
    <label>Security code<input name="cvv" inputmode="numeric" autocomplete="off" placeholder="123" data-testid="sandbox-cvv" required></label>
    <button type="submit" data-testid="sandbox-tokenize">Create test token</button>
  </form>`;
}
