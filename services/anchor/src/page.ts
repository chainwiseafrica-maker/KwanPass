const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** SEP-24 interactive deposit page (opened by the wallet in a popup / webview). */
export function depositPage(input: { session: string; amount: string; card: string; testMode: boolean }): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Top up KwanPass</title>
<style>
body{font-family:system-ui,sans-serif;margin:0;background:#f6f7f9;color:#111}
main{max-width:420px;margin:0 auto;padding:24px}
h1{font-size:1.4rem;margin:0 0 4px}.muted{color:#555;font-size:.9rem}
form,.box{background:#fff;border-radius:12px;padding:16px;margin-top:16px;box-shadow:0 1px 3px #0001}
label{display:block;font-weight:600;margin:12px 0 4px}input,select,button{font:inherit;width:100%;box-sizing:border-box;padding:12px;border-radius:8px;border:1px solid #ccc}
button{background:#0a7d4f;color:#fff;border:0;font-weight:700;margin-top:16px;cursor:pointer}button:disabled{opacity:.6}
.badge{display:inline-block;background:#fff3cd;border-radius:6px;padding:2px 8px;font-size:.8rem}
#status{white-space:pre-wrap}
</style></head><body><main>
<h1>Top up card ${esc(input.card)}</h1>
<p class="muted">KwanPass Anchor · KGHS on Stellar ${input.testMode ? '<span class="badge">Paystack test mode</span>' : ""}</p>
<form id="pay">
<label for="amount">Amount (GH₵)</label><input id="amount" name="amount" inputmode="decimal" required pattern="\\d+(\\.\\d{1,2})?" value="${esc(input.amount)}">
<label for="method">Pay with</label><select id="method" name="method"><option value="momo">Mobile money</option><option value="card">Card</option></select>
<div id="momo"><label for="provider">Network</label><select id="provider" name="provider"><option value="mtn">MTN MoMo</option><option value="vod">Telecel Cash</option><option value="atl">AirtelTigo Money</option></select>
<label for="phone">MoMo number</label><input id="phone" name="phone" inputmode="tel" pattern="0\\d{9}" value="${input.testMode ? "0551234987" : ""}"></div>
<label for="email">Receipt email</label><input id="email" name="email" type="email" required value="${input.testMode ? "rider@example.com" : ""}">
<button id="go">Pay</button></form>
<form id="otpform" hidden><label for="otp">Enter the code sent to your phone</label><input id="otp" inputmode="numeric"><button>Confirm</button></form>
<div class="box" id="statusbox" hidden><strong>Status</strong><p id="status"></p></div>
</main><script>
const session=${JSON.stringify(input.session)};let reference=null;
const $=id=>document.getElementById(id);
$("method").onchange=()=>{$("momo").hidden=$("method").value!=="momo"};
function show(t){$("statusbox").hidden=false;$("status").textContent=t}
async function post(path,body){const r=await fetch(path,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({session,...body})});const j=await r.json();if(!r.ok)throw new Error(j.message||"Request failed");return j}
async function poll(){for(let i=0;i<120;i++){const r=await fetch("status?session="+encodeURIComponent(session)+"&reference="+encodeURIComponent(reference));const j=await r.json();
if(j.state==="completed"){show("Paid. KGHS sent on Stellar: "+j.stellar_tx+"\\nYour card balance updates in a few seconds. You can close this window.");try{window.opener&&window.opener.postMessage({type:"kwanpass:sep24",state:"completed"},"*")}catch(e){};return}
if(j.state==="failed"){show("Payment failed: "+(j.detail||""));return}
show(j.state==="awaiting_payment"?"Waiting for payment approval… "+(j.hint||""):"Payment received, sending KGHS…");await new Promise(r=>setTimeout(r,3000))}}
$("pay").onsubmit=async e=>{e.preventDefault();$("go").disabled=true;try{const j=await post("pay",{amount:$("amount").value,method:$("method").value,provider:$("provider").value,phone:$("phone").value,email:$("email").value});reference=j.reference;
if(j.next==="redirect"){location.href=j.url;return}
if(j.next==="otp"){$("otpform").hidden=false;show(j.display_text||"Enter the OTP");return}
show(j.display_text||"Approve the payment on your phone");poll()}catch(err){show(err.message);$("go").disabled=false}};
$("otpform").onsubmit=async e=>{e.preventDefault();try{const j=await post("otp",{reference,otp:$("otp").value});$("otpform").hidden=true;show(j.display_text||"Processing…");poll()}catch(err){show(err.message)}};
${"" /* card flow returns here with ?reference= */}
const back=new URLSearchParams(location.search).get("reference");if(back){reference=back;$("pay").hidden=true;poll()}
</script></body></html>`;
}

export function simplePage(title: string, body: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title></head><body style="font-family:system-ui;max-width:420px;margin:40px auto;padding:0 16px"><h1>${esc(title)}</h1><p>${esc(body)}</p></body></html>`;
}
