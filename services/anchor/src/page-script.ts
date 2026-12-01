/**
 * Client script for the SEP-24 page. Plain ES2017, no template literals (it is embedded in a
 * template string), no external requests: only this origin's /sep24/pay, /otp and /status.
 * Window config arrives as JSON in #cfg.
 */
export const PAGE_JS = String.raw`
(function(){
"use strict";
var cfg=JSON.parse(document.getElementById("cfg").textContent);
var $=function(id){return document.getElementById(id)};
var reference=cfg.resume?new URLSearchParams(location.search).get("reference"):null,paying=false,finished=false,method="momo",payText=null;
var PREFIX={mtn:["024","025","053","054","055","059"],vod:["020","050"],atl:["026","027","056","057"]};
var NAMES={mtn:"MTN MoMo",vod:"Telecel Cash",atl:"AirtelTigo Money"};
function money(n){return Number(n).toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2})}
function amountValue(){var v=$("amount").value.trim().replace(/,/g,"");return /^\d+(\.\d{1,2})?$/.test(v)?Number(v):NaN}
function setErr(id,msg){var e=$(id+"-err"),i=$(id);if(!e)return;if(msg){e.querySelector("span").textContent=msg;e.hidden=false;i&&i.setAttribute("aria-invalid","true")}else{e.hidden=true;i&&i.removeAttribute("aria-invalid")}}
function digits(v){var d=String(v).replace(/\D/g,"");if(d.indexOf("233")===0&&d.length>9)d="0"+d.slice(3);return d.slice(0,10)}
function fmtPhone(d){return d.length>6?d.slice(0,3)+" "+d.slice(3,6)+" "+d.slice(6):d.length>3?d.slice(0,3)+" "+d.slice(3):d}
function networkOf(d){if(d.length<3)return null;for(var k in PREFIX)if(PREFIX[k].indexOf(d.slice(0,3))>=0)return k;return null}

function amt(){var n=amountValue();return isNaN(n)&&cfg.amount?Number(cfg.amount):n}
function unlockAmount(){
  var fixed=$("amount-fixed"),edit=$("amount-edit"),form=$("form");
  if(fixed)fixed.hidden=true;
  if(edit)edit.hidden=false;
  if(form)form.setAttribute("data-amount-locked","0");
  $("amount").focus();
}
function lockAmountLabel(n){
  var fixed=$("amount-fixed"),val=$("amount-fixed-val"),edit=$("amount-edit"),form=$("form");
  if(!fixed||!val)return;
  val.textContent="GHS "+money(n);
  fixed.hidden=false;
  if(edit)edit.hidden=true;
  if(form)form.setAttribute("data-amount-locked","1");
}
function refreshPayLabel(){
  var n=amountValue(),ok=!isNaN(n);
  $("go-label").textContent=ok?"Pay GHS "+money(n):"Pay";
  var chips=document.querySelectorAll("input[name=quick]");
  for(var i=0;i<chips.length;i++)chips[i].checked=ok&&Number(chips[i].value)===n;
  if($("form").getAttribute("data-amount-locked")==="1"&&ok&&$("amount-fixed-val"))$("amount-fixed-val").textContent="GHS "+money(n);
}
$("amount").addEventListener("input",function(){if(!$("amount-err").hidden)validateAmount();refreshPayLabel()});
var chips=document.querySelectorAll("input[name=quick]");
for(var i=0;i<chips.length;i++)chips[i].addEventListener("change",function(e){$("amount").value=Number(e.target.value).toFixed(2);setErr("amount");refreshPayLabel()});
var changeAmt=$("change-amt");
if(changeAmt)changeAmt.addEventListener("click",unlockAmount);

function validateAmount(){
  var n=amountValue();
  if(isNaN(n)){setErr("amount","Enter an amount like 20 or 20.50");return false}
  if(n<1||n>1000){setErr("amount","Amount must be between GHS 1 and GHS 1,000");return false}
  setErr("amount");return true;
}
function selectMethod(m){
  method=m;
  $("momo").hidden=m!=="momo";$("cardinfo").hidden=m!=="card";
}
var ms=document.querySelectorAll("input[name=method]");
for(var j=0;j<ms.length;j++)ms[j].addEventListener("change",function(e){selectMethod(e.target.value)});

function provider(){return ($("provider")&&$("provider").value)||"mtn"}
function selectProvider(k){if($("provider"))$("provider").value=k}
$("phone").addEventListener("input",function(){
  var d=digits($("phone").value);$("phone").value=fmtPhone(d);if(!$("phone-err").hidden)validatePhone();
  var k=networkOf(d);if(k){selectProvider(k);$("phone-hint").textContent="Detected "+NAMES[k]+"."}else $("phone-hint").textContent="Ghana mobile number, e.g. 055 123 4987.";
});
function validatePhone(){
  var d=digits($("phone").value);
  if(d.length!==10||d.charAt(0)!=="0"||!/^0[25]\d{8}$/.test(d)){setErr("phone","Enter a 10-digit Ghana mobile number, like 055 123 4987");return false}
  setErr("phone");return true;
}
$("email").addEventListener("input",function(){if(!$("email-err").hidden)validateEmail()});
function validateEmail(){
  var v=$("email").value.trim();
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)){setErr("email","Enter a valid email so Paystack can send your receipt");return false}
  setErr("email");return true;
}

function live(t){$("live").textContent=t}
function formError(t){var b=$("formerr");if(!t){b.hidden=true;return}b.querySelector("span").textContent=t;b.hidden=false;if(/Nothing was charged/i.test(t)){try{window.opener&&window.opener.postMessage({type:"kwanpass:sep24",state:"failed",message:t},"*")}catch(e){}}}
function setBusy(b){paying=b;var g=$("go");g.disabled=b;g.setAttribute("aria-busy",b?"true":"false");$("go-ico").hidden=b;$("go-spin").toggleAttribute("hidden",!b);if(b)$("go-label").textContent="Requesting payment…";else refreshPayLabel()}

async function post(path,body){
  var r=await fetch(path,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(Object.assign({session:cfg.session},body))});
  var j={};try{j=await r.json()}catch(e){}
  if(!r.ok)throw new Error(j.message||"Request failed. Check your connection and try again.");
  return j;
}

/* Timeline */
var STEPS=["requested","approve","paid","sent","credited"];
function setStep(name,state,desc,title){
  var li=document.querySelector('[data-step="'+name+'"]');if(!li)return;
  li.setAttribute("data-s",state);
  if(desc!=null)li.querySelector("p").textContent=desc;
  if(title)li.querySelector("h3").textContent=title;
}
function progressUI(on){$("progress").hidden=!on;$("form").hidden=on;$("recap").hidden=!on}
function showRecap(){
  var n=amt();
  if(!isNaN(n))$("recap-amt").textContent="GHS "+money(n);
  var how=method==="card"?"Card via Paystack":NAMES[provider()]+" · "+fmtPhone(digits($("phone").value)).replace(/^(\d{3}) \d{3} (\d{4})$/,"$1 ••• $2");
  $("recap-how").textContent=how;
}
function stage(state,extra){
  setStep("requested","done");
  if(state==="awaiting_payment"){
    var base=payText||(method==="card"?"Finish on Paystack's secure checkout.":"Check your phone for the prompt and enter your MoMo PIN.");
    setStep("approve","active",base+(extra?" "+extra:""));
    setStep("paid","todo");setStep("sent","todo");setStep("credited","todo");live("Waiting for you to approve the payment.");
  }else if(state==="paid"||state==="sending"){
    setStep("approve","done");setStep("paid","done");
    if(!document.querySelector('[data-step="sent"][data-s="slow"]')) setStep("sent","active","Sending KGHS to your card on Stellar…");
    setStep("credited","todo");
    if(document.querySelector('[data-step="sent"][data-s="slow"]')) live("This is taking longer than usual.");
    else live("Payment received. Sending KGHS on Stellar.");
  }
}
function markSlow(ref){
  var who=ref||"this top-up";
  setStep("sent","slow","This is taking longer than usual. You can leave this window open, or reopen it from KwanPass. Support reference "+who+".");
  live("This is taking longer than usual. Support reference "+who+".");
}
function copy(text){
  if(navigator.clipboard&&navigator.clipboard.writeText)return navigator.clipboard.writeText(text);
  return new Promise(function(res,rej){var t=document.createElement("textarea");t.value=text;t.setAttribute("readonly","");t.style.position="fixed";t.style.opacity="0";document.body.appendChild(t);t.select();try{document.execCommand("copy")?res():rej()}catch(e){rej(e)}document.body.removeChild(t)});
}
function complete(tx){
  if(finished)return;finished=true;
  setStep("requested","done");setStep("approve","done");setStep("paid","done");setStep("sent","done","Sent from the KwanPass anchor.");
  setStep("credited","todo","Automatic. KwanPass credits your card as soon as the KGHS lands, usually within a few seconds.");
  document.querySelector('[data-step="credited"]').classList.add("keep");
  var n=amt();
  var short=tx?tx.slice(0,8)+"…"+tx.slice(-8):"";
  $("d-amt").textContent=isNaN(n)?"":"GHS "+money(n)+" → "+money(n)+" KGHS";
  var h=$("d-hash");h.textContent=short;h.setAttribute("data-tx",tx);h.setAttribute("aria-label","Stellar transaction "+tx.slice(0,8)+" to "+tx.slice(-8));
  $("d-link").href=cfg.explorer+"/tx/"+tx;
  $("done").hidden=false;$("recap").hidden=true;
  var hd=$("done-h");hd.focus();live("Top-up sent. KGHS is on its way to your card.");
  try{window.opener&&window.opener.postMessage({type:"kwanpass:sep24",state:"completed",stellar_tx:tx},"*")}catch(e){}
}
function friendly(d){
  var m=/^paystack (\w+): ?(.*)$/.exec(d||"");
  if(m)return "Paystack reported the payment as "+m[1]+(m[2]?" ("+m[2]+")":"")+".";
  if(/amount mismatch/.test(d||""))return "The amount Paystack received did not match this top-up.";
  return d||"Paystack did not complete the payment.";
}
function fail(msg){
  finished=true;
  $("failed").hidden=false;$("fail-msg").textContent=msg;
  var cur=document.querySelector('[data-s="active"]');if(cur)cur.setAttribute("data-s","error");
  $("failed-h").focus();live("The payment did not go through. "+msg);
  try{window.opener&&window.opener.postMessage({type:"kwanpass:sep24",state:"failed",message:msg},"*")}catch(e){}
}
async function poll(){
  progressUI(true);showRecap();
  var misses=0;
  for(var i=0;i<120&&!finished;i++){
    try{
      var r=await fetch("status?session="+encodeURIComponent(cfg.session)+"&reference="+encodeURIComponent(reference),{cache:"no-store"});
      var j=await r.json();
      if(!r.ok)throw new Error(j.message||"status");
      misses=0;
      if(j.state==="completed"&&j.stellar_tx){complete(j.stellar_tx);return}
      if(j.state==="failed"){fail(friendly(j.detail));return}
      stage(j.state,j.hint||"");
      if(i>=24 && (j.state==="paid"||j.state==="sending")) markSlow(reference||"");
    }catch(e){if(++misses>5){fail("We lost the connection. Your payment, if made, is safe: reopen the top-up from KwanPass to see it. Support reference "+(reference||"")+".");return}}
    await new Promise(function(r){setTimeout(r,2500)});
  }
  if(!finished) markSlow(reference||"");
}

$("form").addEventListener("submit",async function(e){
  e.preventDefault();if(paying)return;
  formError("");
  var okA=validateAmount(),okP=method==="momo"?validatePhone():true,okE=validateEmail();
  if(!okA){$("amount").focus();return}
  if(!okP){$("phone").focus();return}
  if(!okE){$("email").focus();return}
  var needKyc=!!$("kyc")&&!$("kyc").hidden;
  if(needKyc){
    var kp=digits($("kyc-phone").value),kid=($("kyc-id").value||"").trim().toUpperCase();
    if(kp.length!==10||kp.charAt(0)!=="0"){setErr("kyc-phone","Enter a 10-digit Ghana mobile number");$("kyc-phone").focus();return}
    setErr("kyc-phone");
    if(!/^GHA-\d{9}-\d$/.test(kid)){setErr("kyc-id","Enter a Ghana Card number like GHA-000000001-0");$("kyc-id").focus();return}
    setErr("kyc-id");
  }
  setBusy(true);
  try{
    var body={amount:amountValue().toFixed(2),method:method,email:$("email").value.trim()};
    if(method==="momo"){body.provider=provider();body.phone=digits($("phone").value)}
    if(needKyc){body.mobile_number=digits($("kyc-phone").value);body.id_number=($("kyc-id").value||"").trim().toUpperCase()}
    var j=await post("pay",body);
    reference=j.reference;
    if(j.next==="redirect"){live("Opening Paystack checkout…");location.href=j.url;return}
    payText=j.display_text||null;stage("awaiting_payment");
    progressUI(true);showRecap();
    if(j.next==="otp"){setStep("approve","active","Paystack sent a code to your phone. Enter it below.","Enter the code");payText="Paystack sent a code to your phone.";$("otpform").hidden=false;$("otp").focus()}
    poll();
  }  catch(err){
    var m=String(err.message||err),exact=/Pay exactly GHS ([\d.]+)/.exec(m);
    if(exact){$("amount").value=exact[1];lockAmountLabel(Number(exact[1]));refreshPayLabel();m="This top-up is already set to GHS "+money(exact[1])+". Pay that amount to continue."}
    if(/Check needed|Ghana Card|mobile number/i.test(m)&&$("kyc")){$("kyc").hidden=false;if(!needKyc)m="Enter your mobile number and Ghana Card number below, then pay again. Nothing was charged."}
    formError(m);setBusy(false);$("formerr").focus();
  }
});
$("otpform").addEventListener("submit",async function(e){
  e.preventDefault();var v=$("otp").value.replace(/\D/g,"");
  if(v.length<4||v.length>8){setErr("otp","Enter the 4 to 8 digit code");$("otp").focus();return}
  setErr("otp");$("otp-go").disabled=true;
  try{var j=await post("otp",{reference:reference,otp:v});$("otpform").hidden=true;payText=j.display_text||"Confirming your code…";setStep("approve","active",payText,"Approve on your phone")}
  catch(err){setErr("otp",String(err.message||err));$("otp-go").disabled=false;$("otp").focus()}
});
$("copy").addEventListener("click",function(){
  var tx=$("d-hash").getAttribute("data-tx");
  copy(tx).then(function(){$("copy-msg").textContent="Copied";live("Transaction hash copied.")},function(){$("copy-msg").textContent="Press and hold the hash to copy"});
  setTimeout(function(){$("copy-msg").textContent=""},2500);
});
$("back").addEventListener("click",function(){
  try{window.opener&&window.opener.postMessage({type:"kwanpass:sep24",state:"completed",stellar_tx:$("d-hash").getAttribute("data-tx")},"*");window.opener&&window.opener.focus()}catch(e){}
  window.close();
  setTimeout(function(){$("back-msg").hidden=false},250);
});
$("close").addEventListener("click",function(){window.close();setTimeout(function(){$("close-msg").hidden=false},250)});

refreshPayLabel();selectMethod("momo");
if($("phone").value)$("phone").dispatchEvent(new Event("input"));
if(cfg.watch){
  reference=cfg.watch.reference||reference;
  progressUI(true);
  if(!isNaN(amt())) $("recap-amt").textContent="GHS "+money(amt());
  $("recap-how").textContent="Paystack";
  $("recap").hidden=false;
  if(cfg.watch.state==="completed"&&cfg.watch.stellar_tx) complete(cfg.watch.stellar_tx);
  else if(cfg.watch.state==="failed") fail(friendly(cfg.watch.detail));
  else if(reference){stage(cfg.watch.state==="awaiting_payment"?"awaiting_payment":"paid");poll();}
  else markSlow(cfg.watch.support||"");
}else if(reference){method="card";setStep("approve","active",null,"Pay on Paystack checkout");progressUI(true);$("recap-amt").textContent=cfg.amount?"GHS "+money(cfg.amount):"";$("recap-how").textContent="Card via Paystack";stage("awaiting_payment");poll()}
})();
`;
