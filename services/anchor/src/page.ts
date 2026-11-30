import { PAGE_JS } from "./page-script.js";
import { PAGE_CSS } from "./page-style.js";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
/** JSON for an inline <script type="application/json">: no "<" so "</script>" can never appear. */
const jsonForScript = (v: unknown) => JSON.stringify(v).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");

export interface DepositPageInput {
  session: string;
  amount: string;
  card: string;
  testMode: boolean;
  /** stellar.expert base for the network the anchor pays on, e.g. https://stellar.expert/explorer/testnet */
  explorer?: string;
  /** Network label for the badge, e.g. "Testnet". Omit on mainnet. */
  network?: string;
  /** True on /sep24/resume (returning from Paystack's hosted card checkout). */
  resume?: boolean;
  /** Set when the rider reopens a top-up that has already left the payment form. */
  watch?: { reference: string; state: string; detail: string; stellar_tx: string; support: string } | null;
  /** Show the first-time Ghana Card check on this page when the anchor has no accepted rider. */
  needsKyc?: boolean;
}

/** The KwanPass mark: used inline in the header and as the tab icon (/sep24/assets/icon.svg). */
const MARK = `<rect width="64" height="64" rx="14" fill="#0d3b2a"/><rect y="46" width="64" height="6" fill="#f2b705"/><rect y="52" width="64" height="6" fill="#b8202b"/><text x="32" y="39" text-anchor="middle" font-family="Archivo Variable,Archivo,system-ui,sans-serif" font-size="30" font-weight="800" fill="#fbf6e6">K</text>`;
export const ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${MARK}</svg>`;

/** Lucide-style icons (24px grid, 2px round stroke), referenced with <use>. */
const ICONS = `<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false"><defs>
<symbol id="i-phone" viewBox="0 0 24 24"><rect width="14" height="20" x="5" y="2" rx="2" ry="2"/><path d="M12 18h.01"/></symbol>
<symbol id="i-card" viewBox="0 0 24 24"><rect width="20" height="14" x="2" y="5" rx="2"/><line x1="2" x2="22" y1="10" y2="10"/></symbol>
<symbol id="i-lock" viewBox="0 0 24 24"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></symbol>
<symbol id="i-check" viewBox="0 0 24 24"><path d="M20 6 9 17l-5-5"/></symbol>
<symbol id="i-copy" viewBox="0 0 24 24"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></symbol>
<symbol id="i-ext" viewBox="0 0 24 24"><path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></symbol>
<symbol id="i-shield" viewBox="0 0 24 24"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/></symbol>
<symbol id="i-alert" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/></symbol>
<symbol id="i-flask" viewBox="0 0 24 24"><path d="M10 2v7.527a2 2 0 0 1-.211.896L4.72 20.55a1 1 0 0 0 .9 1.45h12.76a1 1 0 0 0 .9-1.45l-5.069-10.127A2 2 0 0 1 14 9.527V2"/><path d="M8.5 2h7"/><path d="M7 16h10"/></symbol>
<symbol id="i-spin" viewBox="0 0 24 24"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></symbol>
<symbol id="i-nfc" viewBox="0 0 24 24"><path d="M6 8.32a7.43 7.43 0 0 1 0 7.36"/><path d="M9.46 6.21a11.76 11.76 0 0 1 0 11.58"/><path d="M12.91 4.1a15.91 15.91 0 0 1 .01 15.8"/><path d="M16.37 2a20.16 20.16 0 0 1 0 20"/></symbol>
<symbol id="i-clock" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></symbol>
<symbol id="i-arrow" viewBox="0 0 24 24"><path d="m12 19-7-7 7-7"/><path d="M19 12H5"/></symbol>
</defs></svg>`;
const ico = (id: string, cls = "") => `<svg class="i ${cls}" aria-hidden="true" focusable="false"><use href="#i-${id}"/></svg>`;

const STEP = (key: string, title: string, desc: string, state: string) =>
  `<li data-step="${key}" data-s="${state}"><span class="dotc" aria-hidden="true">${ico("check", "k-ok")}${ico("spin", "k-spin spin")}${ico("alert", "k-bad")}</span><div><h3>${title}</h3><p>${desc}</p></div></li>`;

/** SEP-24 interactive deposit page (opened by the wallet in a popup / webview). */
export function depositPage(input: DepositPageInput): string {
  const cfg = {
    session: input.session,
    amount: input.amount || "",
    explorer: input.explorer ?? "https://stellar.expert/explorer/testnet",
    resume: Boolean(input.resume),
    watch: input.watch ?? null,
    needsKyc: Boolean(input.needsKyc),
  };
  const badge = [input.network ? `${input.network}` : "", input.testMode ? "Paystack test mode" : ""].filter(Boolean);
  const title = input.card ? `Top up card ${esc(input.card)}` : "Top up your card";
  const amount = esc(/^\d+(\.\d+)?$/.test(input.amount) ? Number(input.amount).toFixed(2) : input.amount || "");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="color-scheme" content="light"><meta name="theme-color" content="#0d3b2a"><meta name="referrer" content="no-referrer">
<title>${title} · KwanPass</title>
<link rel="icon" href="assets/icon.svg" type="image/svg+xml">
<link rel="preload" href="assets/archivo.woff2" as="font" type="font/woff2" crossorigin>
<style>${PAGE_CSS}</style></head><body>
${ICONS}
<a class="skip" href="#main">Skip to payment</a>
<div class="shell"><div class="weave" aria-hidden="true"></div>
<main id="main">
<header class="top">
<div class="brand"><svg viewBox="0 0 64 64" aria-hidden="true">${MARK}</svg>KwanPass</div>
${badge.length ? `<span class="badge">${ico("flask")}${esc(badge.join(" · "))}</span>` : ""}
</header>

<section class="pass" aria-labelledby="t">
<p class="eyebrow">${ico("nfc")}Tap-to-pay transit card</p>
<h1 id="t">${input.card ? `<span>Top up card</span>${esc(input.card)}` : "Top up your card"}</h1>
<p class="sub">Your money becomes KGHS, a Ghana cedi token on Stellar${input.network ? ` ${esc(input.network)}` : ""}. 1 KGHS = GHS 1.</p>
</section>

<p id="live" class="sr" role="status" aria-live="polite"></p>

<section class="panel recap" id="recap" hidden aria-label="Your payment"><div><span>You are paying</span><br><b id="recap-amt"></b></div><span id="recap-how"></span></section>

<section class="panel" id="done" hidden aria-labelledby="done-h">
<div class="done">
<div class="ring" aria-hidden="true">${ico("check")}</div>
<h2 id="done-h" tabindex="-1">Top-up sent</h2>
<p class="lead">Your KGHS is on its way to the card. The balance in KwanPass updates in a few seconds.</p>
<dl class="kv">
<div><dt>You paid</dt><dd id="d-amt"></dd></div>
<div><dt>You get</dt><dd id="d-get"></dd></div>
<div><dt>Transaction</dt><dd><span class="hash"><code id="d-hash"></code><button type="button" class="icon-btn" id="copy" aria-label="Copy full transaction hash">${ico("copy")}</button></span></dd></div>
</dl>
<p class="hint" id="copy-msg" role="status" style="min-height:1.2em;text-align:right"></p>
<div class="links">
<button type="button" class="btn" id="back">${ico("arrow")}Back to KwanPass</button>
<a class="linkrow" id="d-link" href="#" target="_blank" rel="noopener noreferrer">View on Stellar Expert${ico("ext")}<span class="sr"> (opens in a new tab)</span></a>
<p class="hint" id="back-msg" hidden>You can close this tab and go back to KwanPass.</p>
</div></div></section>

<section class="panel" id="failed" hidden aria-labelledby="failed-h">
<div class="fail"><div class="ring" aria-hidden="true">${ico("alert")}</div><div>
<h2 id="failed-h" tabindex="-1">Payment not completed</h2><p id="fail-msg"></p>
<p class="hint">Nothing was sent to your card. Start a new top-up from KwanPass.</p>
<p style="margin-top:12px"><button type="button" class="btn ghost sm" id="close">Close</button></p><p class="hint" id="close-msg" hidden>You can close this tab now.</p>
</div></div></section>

<form class="panel" id="form" novalidate autocomplete="on">
<fieldset>
<legend>Amount</legend>
<div class="chips" role="group" aria-label="Quick amounts">
${[10, 20, 50, 100].map((n) => `<label class="chip"><input type="radio" name="quick" value="${n}"><span>GHS ${n}</span></label>`).join("")}
</div>
<div style="margin-top:12px"><label class="lbl" for="amount">Or enter another amount (GHS)</label>
<div class="field"><span class="pre" aria-hidden="true">GHS</span><input class="in pad" id="amount" name="amount" inputmode="decimal" autocomplete="off" required aria-describedby="amount-err amount-hint" value="${amount}"></div>
<p class="hint" id="amount-hint">Between GHS 1 and GHS 1,000.</p>
<p class="err" id="amount-err" hidden>${ico("alert")}<span></span></p></div>
<dl class="sum" aria-label="Summary">
<div><dt>You pay</dt><dd id="s-pay">—</dd></div>
<div><dt>Fee</dt><dd>GHS 0.00</dd></div>
<div class="get"><dt>You get</dt><dd id="s-get">—</dd></div>
</dl>
</fieldset>

<fieldset>
<legend>Pay with</legend>
<div class="methods" role="radiogroup" aria-label="Pay with">
<label class="method"><input type="radio" name="method" value="momo" checked><span class="c"><b>${ico("phone")}Mobile money${ico("check", "ck")}</b><small>MTN, Telecel or AirtelTigo</small></span></label>
<label class="method"><input type="radio" name="method" value="card"><span class="c"><b>${ico("card")}Card${ico("check", "ck")}</b><small>Visa or Mastercard</small></span></label>
</div>
</fieldset>

<div id="momo">
<fieldset>
<legend>Network</legend>
<div class="tiles" role="radiogroup" aria-label="Mobile money network">
<label class="tile"><input type="radio" name="provider" value="mtn" checked><span><i class="dot" style="background:#ffcc00"></i>MTN${ico("check", "ck")}</span></label>
<label class="tile"><input type="radio" name="provider" value="vod"><span><i class="dot" style="background:#e60000"></i>Telecel${ico("check", "ck")}</span></label>
<label class="tile"><input type="radio" name="provider" value="atl"><span><i class="dot" style="background:#1d4ed8"></i>AirtelTigo${ico("check", "ck")}</span></label>
</div>
</fieldset>
<div style="margin-bottom:20px">
<label class="lbl" for="phone">MoMo number</label>
<input class="in" id="phone" name="phone" type="tel" inputmode="numeric" autocomplete="tel-national" placeholder="055 123 4987" required aria-describedby="phone-err phone-hint" value="${input.testMode ? "055 123 4987" : ""}">
<p class="hint" id="phone-hint">Ghana mobile number, e.g. 055 123 4987.</p>
<p class="err" id="phone-err" hidden>${ico("alert")}<span></span></p>
${input.testMode ? `<div class="note warn" style="margin-top:10px">${ico("flask")}<span>Test mode: Paystack's test MTN number is filled in and approves by itself. No real money moves.</span></div>` : ""}
</div>
</div>
<div id="cardinfo" class="note" style="margin-bottom:20px" hidden>${ico("shield")}<span>You will finish on Paystack's secure checkout. KwanPass never sees your card number.</span></div>

<div style="margin-bottom:20px">
<label class="lbl" for="email">Receipt email</label>
<input class="in" id="email" name="email" type="email" autocomplete="email" inputmode="email" placeholder="you@example.com" required aria-describedby="email-err" value="${input.testMode ? "rider@example.com" : ""}">
<p class="err" id="email-err" hidden>${ico("alert")}<span></span></p>
</div>

<div id="kyc" ${input.needsKyc ? "" : "hidden"}>
<fieldset>
<legend>Check before you pay</legend>
<p class="hint" style="margin:0 0 12px">The first time you add money, enter your mobile number and Ghana Card number. Test mode: GHA-000000001-0 passes.</p>
<label class="lbl" for="kyc-phone">Mobile number</label>
<input class="in" id="kyc-phone" name="mobile_number" type="tel" inputmode="numeric" autocomplete="tel-national" placeholder="0240000000" aria-describedby="kyc-phone-err" value="${input.testMode && input.needsKyc ? "0240000000" : ""}">
<p class="err" id="kyc-phone-err" hidden>${ico("alert")}<span></span></p>
<label class="lbl" for="kyc-id" style="margin-top:12px">Ghana Card number</label>
<input class="in" id="kyc-id" name="id_number" autocomplete="off" spellcheck="false" autocapitalize="characters" placeholder="GHA-000000001-0" aria-describedby="kyc-id-err" value="${input.testMode && input.needsKyc ? "GHA-000000001-0" : ""}">
<p class="err" id="kyc-id-err" hidden>${ico("alert")}<span></span></p>
</fieldset>
</div>

<p class="err formerr" id="formerr" role="alert" tabindex="-1" hidden>${ico("alert")}<span></span></p>
<button class="btn" id="go" type="submit"><svg class="i spin" id="go-spin" hidden aria-hidden="true" focusable="false"><use href="#i-spin"/></svg><span id="go-ico">${ico("lock")}</span><span id="go-label">Pay</span></button>
</form>

<section class="panel" id="progress" hidden aria-labelledby="pt">
<h2 id="pt" style="margin:0 0 16px;font-size:1.125rem">Where your top-up is</h2>
<ol class="steps">
${STEP("requested", "Payment requested", "", "active")}
${STEP("approve", input.resume ? "Pay on Paystack checkout" : "Approve on your phone", "", "todo")}
${STEP("paid", "Payment received", "Paystack confirmed your payment.", "todo")}
${STEP("sent", "KGHS sent on Stellar", "", "todo")}
${STEP("credited", "Card credited", "", "todo")}
</ol>
<form id="otpform" class="otp" hidden novalidate>
<label class="lbl" for="otp">Code from Paystack</label>
<div class="row"><input class="in" id="otp" name="otp" inputmode="numeric" autocomplete="one-time-code" maxlength="8" aria-describedby="otp-err"><button class="btn sm" id="otp-go" type="submit">Confirm</button></div>
<p class="err" id="otp-err" hidden>${ico("alert")}<span></span></p>
</form>
</section>

<p class="foot">${ico("lock")}<span>Payments by Paystack${input.testMode ? " in test mode" : ""}. KGHS is paid out from the KwanPass anchor on Stellar${input.network ? ` ${esc(input.network)}` : ""}.</span></p>
</main></div>
<script type="application/json" id="cfg">${jsonForScript(cfg)}</script>
<script>${PAGE_JS}</script>
</body></html>`;
}

export function withdrawPage(input: { session: string; amount: string; testMode: boolean; network?: string }): string {
  const amount = esc(/^\d+(\.\d+)?$/.test(input.amount) ? Number(input.amount).toFixed(2) : input.amount || "");
  const badge = [input.network ?? "", input.testMode ? "Paystack test mode" : ""].filter(Boolean).join(" · ");
  const cfg = jsonForScript({ session: input.session, amount });
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Withdraw to mobile money · KwanPass</title><link rel="icon" href="assets/icon.svg" type="image/svg+xml"><style>${PAGE_CSS}</style></head><body>
<div class="shell"><div class="weave" aria-hidden="true"></div><main id="main">
<header class="top"><div class="brand"><svg viewBox="0 0 64 64" aria-hidden="true">${MARK}</svg>KwanPass</div>${badge ? `<span class="badge">${esc(badge)}</span>` : ""}</header>
<section class="panel"><h1 id="t" style="margin:0 0 8px;font-size:1.5rem">Withdraw to mobile money</h1>
<p style="margin:0 0 12px;color:var(--muted)">Enter the MoMo number, then send the KGHS from your wallet. No real cedis move.</p>
<p style="margin:0 0 12px">Amount <strong>${amount || "—"} GHS</strong></p>
<form id="wd">
<label class="lbl" for="phone">MoMo number</label>
<input class="in" id="phone" name="phone" inputmode="numeric" value="0551234987" autocomplete="tel">
<label class="lbl" for="provider">Network</label>
<select class="in" id="provider" name="provider"><option>MTN</option><option>VOD</option><option>ATL</option></select>
<button class="btn" id="go" type="submit">Withdraw in test mode</button>
<p class="err" id="err" hidden></p>
</form>
<section id="done" hidden><h2 style="margin:0 0 8px">Send KGHS from your wallet</h2><p id="done-body"></p></section>
</section></main></div>
<script type="application/json" id="cfg">${cfg}</script>
<script>
var cfg = JSON.parse(document.getElementById("cfg").textContent);
document.getElementById("wd").addEventListener("submit", function (ev) {
  ev.preventDefault();
  var err = document.getElementById("err");
  err.hidden = true;
  fetch("withdraw", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ session: cfg.session, phone: document.getElementById("phone").value, provider: document.getElementById("provider").value }) })
    .then(function (res) { return res.json().then(function (body) { return { ok: res.ok, body: body }; }); })
    .then(function (out) {
      if (!out.ok) { err.hidden = false; err.textContent = (out.body && out.body.message) || "Withdraw did not finish."; return; }
      document.getElementById("wd").hidden = true;
      document.getElementById("done").hidden = false;
      document.getElementById("t").textContent = "Send KGHS from your wallet";
      document.getElementById("done-body").textContent = (out.body && out.body.message) || "Send the KGHS from your wallet.";
    })
    .catch(function () { err.hidden = false; err.textContent = "Withdraw did not finish."; });
});
</script>
</body></html>`;
}

export function simplePage(title: string, body: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)} · KwanPass</title>
<link rel="icon" href="assets/icon.svg" type="image/svg+xml"><style>${PAGE_CSS}</style></head><body><div class="shell"><div class="weave" aria-hidden="true"></div><main id="main">
<header class="top"><div class="brand"><svg viewBox="0 0 64 64" aria-hidden="true">${MARK}</svg>KwanPass</div></header>
<section class="panel"><h1 style="margin:0 0 8px;font-size:1.5rem">${esc(title)}</h1><p style="margin:0;color:var(--muted)">${esc(body)}</p></section>
</main></div></body></html>`;
}
