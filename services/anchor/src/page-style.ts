/**
 * Styles for the SEP-24 interactive page. Same "Daylight Kente" tokens as apps/web/src/styles.css
 * (docs/DESIGN.md), written for a 440px popup first. Inline on purpose: the page's CSP is
 * default-src 'self' + inline style/script, so nothing external can load.
 */
export const PAGE_CSS = String.raw`
@font-face{font-family:"Archivo Variable";font-style:normal;font-display:swap;font-weight:100 900;src:url("assets/archivo.woff2") format("woff2")}
:root{color-scheme:light;
--bg:#eef1ea;--surface:#fff;--card:#f7f9f5;--ink:#0f2a1f;--muted:#4a5d54;--line:#d5ddd4;--line-strong:#8fa095;
--forest:#0a6b47;--forest-deep:#0d3b2a;--forest-press:#08573a;--kente:#f2b705;--kente-ink:#8a6400;--kola:#b8202b;
--ok-bg:#e3f4ea;--ok-ink:#0b4d33;--bad-bg:#fde8e8;--bad-ink:#7a1018;--warn-bg:#fff4cc;--warn-ink:#5c4300;
--weave:repeating-linear-gradient(90deg,#f2b705 0 18px,#0d3b2a 18px 22px,#0a6b47 22px 34px,#0d3b2a 34px 38px,#b8202b 38px 44px,#0d3b2a 44px 48px,#f2b705 48px 54px,#fbf6e6 54px 56px);
--shadow-2:0 2px 6px rgba(15,42,31,.06),0 12px 28px -12px rgba(15,42,31,.18);
--r-sm:10px;--r:14px;--r-lg:22px;--tap:48px;
--font:"Archivo Variable","Archivo",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--ink);font:400 1rem/1.5 var(--font);-webkit-font-smoothing:antialiased;min-height:100%;overflow:auto}
button,input{font:inherit;color:inherit}
button{cursor:pointer}
svg.i{width:1.25em;height:1.25em;flex:none;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
:focus-visible{outline:3px solid var(--forest);outline-offset:3px}
::selection{background:var(--kente);color:var(--ink)}
.sr{position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0}
.skip{position:absolute;left:12px;top:8px;z-index:9;transform:translateY(-160%);background:var(--kente);color:var(--ink);padding:8px 16px;border-radius:var(--r-sm);font-weight:800;text-decoration:none}
.skip:focus{transform:none}
.weave{height:6px;background:var(--weave)}
main{max-width:440px;margin:0 auto;padding:10px 14px calc(12px + env(safe-area-inset-bottom,0px))}
@media (min-width:600px){body{padding:16px 0}.shell{max-width:440px;margin:0 auto;border-radius:var(--r-lg);overflow:hidden;box-shadow:var(--shadow-2);background:var(--bg);border:1px solid var(--line)}}
.top{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin:2px 0 10px}
.brand{display:flex;align-items:center;gap:10px;font-weight:800;letter-spacing:-.01em;font-size:1.125rem}
.brand svg{width:32px;height:32px;border-radius:9px}
.badge{display:inline-flex;align-items:center;gap:6px;background:var(--warn-bg);color:var(--warn-ink);border:1px solid #e7cf7a;border-radius:999px;padding:4px 12px 4px 10px;font-size:.8125rem;font-weight:700;line-height:1.3}
.pass{position:relative;overflow:hidden;background:var(--forest-deep);color:#fbf6e6;border-radius:var(--r-lg);padding:16px 18px 22px;box-shadow:0 1px 0 rgba(255,255,255,.08) inset,0 18px 40px -16px rgba(13,59,42,.55)}
.pass::after{content:"";position:absolute;left:0;right:0;bottom:0;height:6px;background:var(--weave)}
.pass .eyebrow{display:flex;align-items:center;gap:8px;margin:0;font-size:.8125rem;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:#cfe3d8}
.pass h1{margin:4px 0 2px;font-size:1.625rem;line-height:1.15;font-weight:800;letter-spacing:-.02em;font-variant-numeric:tabular-nums}
.pass h1 span{display:block;font-size:.875rem;font-weight:600;letter-spacing:0;color:#cfe3d8}
.pass p.sub{margin:4px 0 0;font-size:.875rem;color:#e7efe9}
.panel{background:var(--surface);border:1px solid var(--line);border-radius:var(--r-lg);padding:16px;margin-top:12px;box-shadow:var(--shadow-2)}
fieldset{border:0;margin:0 0 14px;padding:0;min-width:0}
legend,.lbl{display:block;padding:0;margin:0 0 8px;font-weight:700;font-size:.9375rem}
.opt{font-weight:500;color:var(--muted)}
.amt-fixed{margin:0;padding:14px 16px;border:1.5px solid var(--line-strong);border-radius:var(--r-sm);background:var(--card);font-size:1rem;line-height:1.45}
.amt-fixed b{font-variant-numeric:tabular-nums}
.linkish{display:inline;margin:0;padding:0;border:0;background:none;color:var(--forest);font:inherit;font-weight:700;text-decoration:underline;cursor:pointer}
.linkish:focus-visible{outline:3px solid var(--forest);outline-offset:2px}
.chips{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}
.chip,.tile,.method{position:relative}
.chip input,.tile input,.method input{position:absolute;inset:0;opacity:0;margin:0;cursor:pointer;width:100%;height:100%}
.chip span{display:flex;align-items:center;justify-content:center;min-height:var(--tap);border:1.5px solid var(--line-strong);border-radius:var(--r-sm);background:var(--surface);font-weight:700;font-variant-numeric:tabular-nums;transition:background .12s,border-color .12s,color .12s}
.chip input:checked+span{background:var(--forest);border-color:var(--forest);color:#fff}
.chip input:focus-visible+span,.tile input:focus-visible+span,.method input:focus-visible+span{outline:3px solid var(--forest);outline-offset:3px}
.field{position:relative}
.field .pre{position:absolute;left:14px;top:0;height:54px;display:flex;align-items:center;color:var(--muted);font-weight:700;pointer-events:none}
input.in{width:100%;height:54px;padding:0 14px;border:1.5px solid var(--line-strong);border-radius:var(--r-sm);background:var(--surface);font-size:1.0625rem;font-weight:600;font-variant-numeric:tabular-nums}
input.in.pad{padding-left:58px}
input.in::placeholder{color:#66786e;font-weight:500}
input.in[aria-invalid=true]{border-color:var(--kola);background:#fff8f8}
.hint{margin:6px 0 0;font-size:.8125rem;color:var(--muted)}
.err{margin:6px 0 0;font-size:.875rem;font-weight:600;color:var(--bad-ink);display:flex;gap:6px;align-items:flex-start}
.err[hidden]{display:none}
.sum{margin:12px 0 0;padding:12px 14px;background:var(--card);border:1px solid var(--line);border-radius:var(--r-sm);display:grid;gap:4px;font-variant-numeric:tabular-nums}
.sum div{display:flex;justify-content:space-between;gap:12px;font-size:.9375rem}
.sum dt{color:var(--muted)}.sum dd{margin:0;font-weight:600}
.sum .get{border-top:1px dashed var(--line-strong);padding-top:8px;margin-top:4px;font-size:1.0625rem}
.sum .get dt{color:var(--ink);font-weight:700}.sum .get dd{font-weight:800;color:var(--forest)}
.methods{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.method span.c{position:relative;display:flex;flex-direction:column;gap:2px;min-height:76px;padding:12px;border:1.5px solid var(--line-strong);border-radius:var(--r);background:var(--surface);transition:background .12s,border-color .12s}
.method span.c b{display:flex;align-items:center;gap:8px;font-weight:700;padding-right:22px}
.method svg.ck{position:absolute;top:10px;right:10px;margin:0}
.method span.c small{color:var(--muted);font-size:.8125rem;line-height:1.35}
.method input:checked+span.c{border-color:var(--forest);background:var(--ok-bg);box-shadow:inset 0 0 0 1px var(--forest)}
svg.ck{display:none;margin-left:auto;width:20px;height:20px;padding:3px;border-radius:50%;background:var(--forest);color:#fff;stroke-width:3.5}
.method input:checked+span.c svg.ck,.tile input:checked+span svg.ck{display:block}
.tiles{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
.tile span{display:flex;align-items:center;gap:8px;min-height:var(--tap);padding:0 10px;white-space:nowrap;border:1.5px solid var(--line-strong);border-radius:var(--r-sm);background:var(--surface);font-weight:700;font-size:.875rem;line-height:1.2;transition:background .12s,border-color .12s}
.tile input:checked+span{border-color:var(--forest);background:var(--ok-bg);box-shadow:inset 0 0 0 1px var(--forest)}
.tile .dot{width:10px;height:10px;border-radius:50%;flex:none;box-shadow:0 0 0 1px rgba(15,42,31,.35)}
.note{display:flex;gap:10px;align-items:flex-start;padding:12px 14px;border-radius:var(--r-sm);background:var(--ok-bg);color:var(--ok-ink);font-size:.875rem;line-height:1.45}
.note.warn{background:var(--warn-bg);color:var(--warn-ink)}
.note svg{margin-top:2px}
.btn{display:flex;align-items:center;justify-content:center;gap:10px;width:100%;min-height:56px;padding:0 20px;border:0;border-radius:var(--r);background:var(--forest);color:#fff;font-weight:800;font-size:1.0625rem;letter-spacing:.01em;box-shadow:inset 0 -3px 0 var(--forest-deep);text-decoration:none;transition:background .12s,transform .08s}
.btn:hover{background:var(--forest-press)}.btn:active{transform:translateY(1px)}
.btn[disabled],.btn[aria-disabled=true]{background:#46705f;cursor:progress}
.btn.ghost{background:var(--surface);color:var(--forest);border:1.5px solid var(--forest);box-shadow:none}
.btn.ghost:hover{background:var(--ok-bg)}
.btn.sm{min-height:var(--tap);font-size:.9375rem;width:auto;padding:0 16px}
.formerr{margin:0 0 12px}
.spin{animation:spin .8s linear infinite}
@keyframes spin{to{transform:rotate(360deg)}}
.recap{display:flex;align-items:center;gap:10px;justify-content:space-between;flex-wrap:wrap;font-variant-numeric:tabular-nums}
.recap b{font-size:1.25rem}
.recap span{color:var(--muted);font-size:.875rem}
.steps{list-style:none;margin:0;padding:0}
.steps li{position:relative;display:grid;grid-template-columns:32px 1fr;gap:12px;padding-bottom:20px}
.steps li:last-child{padding-bottom:0}
.steps li::before{content:"";position:absolute;left:15px;top:32px;bottom:2px;width:2px;background:var(--line)}
.steps li:last-child::before{display:none}
.steps li[data-s=done]::before{background:var(--forest)}
.dotc{width:32px;height:32px;border-radius:50%;display:grid;place-items:center;border:2px solid var(--line-strong);background:var(--surface);color:var(--muted)}
.dotc svg{width:16px;height:16px;display:none}
[data-s=done] .dotc{background:var(--forest);border-color:var(--forest);color:#fff}
[data-s=done] .dotc .k-ok,[data-s=active] .dotc .k-spin,[data-s=error] .dotc .k-bad,[data-s=slow] .dotc .k-bad{display:block}
[data-s=active] .dotc{border-color:var(--forest);color:var(--forest)}
[data-s=slow] .dotc{border-color:#8a5a00;color:#8a5a00;background:#fff8e8}
[data-s=error] .dotc{background:var(--kola);border-color:var(--kola);color:#fff}
.steps h3{margin:3px 0 0;font-size:1rem;font-weight:700}
.steps li[data-s=todo] h3{color:var(--muted);font-weight:600}
.steps p{margin:2px 0 0;font-size:.875rem;color:var(--muted)}
.steps p:empty{display:none!important}
.steps li[data-s=todo] p,.steps li[data-s=done] p{display:none}
.steps li[data-s=todo].keep p,.steps li.keep[data-s=done] p{display:block}
.otp{margin-top:12px;padding:14px;background:var(--card);border:1px solid var(--line);border-radius:var(--r-sm)}
.otp[hidden],[hidden]{display:none!important}
.otp .row{display:flex;gap:8px;margin-top:8px}
.otp .row .in{flex:1;letter-spacing:.3em;text-align:center}
.done{text-align:center}
.done .ring{width:64px;height:64px;margin:0 auto 12px;border-radius:50%;background:var(--forest);color:#fff;display:grid;place-items:center;box-shadow:0 0 0 8px var(--ok-bg);animation:pop .4s cubic-bezier(.34,1.56,.64,1)}
.done .ring svg{width:32px;height:32px;stroke-width:3}
@keyframes pop{from{transform:scale(.6);opacity:0}to{transform:none;opacity:1}}
.done h2{margin:0;font-size:1.5rem;letter-spacing:-.01em}
.done h2:focus{outline:none}
.done .lead{margin:6px 0 0;color:var(--muted)}
.kv{margin:16px 0 0;padding:4px 14px;text-align:left;border:1px solid var(--line);border-radius:var(--r-sm);background:var(--card)}
.kv div{flex-wrap:wrap;display:flex;justify-content:space-between;align-items:center;gap:12px;padding:10px 0;border-bottom:1px solid var(--line);font-size:.9375rem}
.kv div:last-child{border-bottom:0}
.kv dt{color:var(--muted);flex:none}.kv dd{margin:0;font-weight:700;font-variant-numeric:tabular-nums;text-align:right;min-width:0}
.hash{display:inline-flex;white-space:nowrap;align-items:center;gap:8px;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-weight:600;font-size:.875rem}
.icon-btn{display:inline-grid;place-items:center;min-width:44px;min-height:44px;border:1.5px solid var(--line-strong);border-radius:var(--r-sm);background:var(--surface);color:var(--forest)}
.icon-btn:hover{background:var(--ok-bg)}
.links{display:flex;flex-direction:column;gap:10px;margin-top:16px}
.linkrow{display:flex;align-items:center;justify-content:center;gap:8px;min-height:var(--tap);font-weight:700;color:var(--forest)}
.fail{display:flex;gap:12px;align-items:flex-start}
.fail .ring{width:40px;height:40px;border-radius:50%;background:var(--kola);color:#fff;display:grid;place-items:center;flex:none}
.fail h2{margin:0 0 2px;font-size:1.25rem}
.fail h2:focus{outline:none}
.fail p{margin:0;color:var(--bad-ink)}
.foot{margin:20px 4px 0;display:flex;gap:8px;align-items:flex-start;color:var(--muted);font-size:.8125rem;line-height:1.45}
@media (max-width:360px){.tiles{grid-template-columns:1fr}.methods{grid-template-columns:1fr}.chips{grid-template-columns:repeat(2,1fr)}}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation-duration:.001ms!important;animation-iteration-count:1!important;transition:none!important;scroll-behavior:auto!important}.spin{animation:none}}
@media (forced-colors:active){.chip input:checked+span,.method input:checked+span.c,.tile input:checked+span{outline:3px solid Highlight}}
`;
