"""Free-hosting, synthetic-only PalmPay demonstration.
The original Flask/PyTorch application remains unchanged.
"""
from flask import Flask, Response, jsonify, render_template

app = Flask(__name__)

PAGE = """<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>PalmPay | Safe demo</title>
<style>
:root{color-scheme:dark;--bg:#0a1020;--panel:#121c30;--line:#283852;--mint:#65e6b4;--muted:#aabbd1}
*{box-sizing:border-box}body{margin:0;background:radial-gradient(ellipse at top right,#173a3c,var(--bg) 55%);font:16px system-ui,sans-serif;color:#f5f8ff;min-height:100vh}main{max-width:1060px;margin:auto;padding:28px 20px 50px}header{display:flex;align-items:center;justify-content:space-between;gap:12px;border-bottom:1px solid var(--line);padding-bottom:18px}.brand{font-size:24px;font-weight:750;letter-spacing:-1px}.brand span{color:var(--mint)}.tag{font-size:12px;letter-spacing:1px;color:var(--mint);border:1px solid #326755;border-radius:20px;padding:7px 12px}h1{font-size:clamp(30px,5vw,52px);letter-spacing:-2px;line-height:1.05;margin:32px 0 12px}p{color:var(--muted);line-height:1.6}.notice{border-left:3px solid var(--mint);padding:12px 16px;background:#102638;border-radius:5px;margin:24px 0;font-size:14px}.grid{display:grid;grid-template-columns:1fr 1fr;gap:18px}.panel{background:var(--panel);border:1px solid var(--line);border-radius:18px;padding:24px}.step{font-size:12px;color:var(--mint);font-weight:700;letter-spacing:1px}h2{font-size:22px;margin:10px 0}label{display:block;font-size:14px;color:var(--muted);margin:16px 0 7px}select,input{width:100%;padding:12px;background:#0c1525;border:1px solid var(--line);border-radius:9px;color:white;font:inherit}button{border:0;border-radius:10px;background:var(--mint);color:#09231b;font:inherit;font-weight:700;padding:12px 15px;cursor:pointer;margin-top:14px;width:100%}button:disabled{opacity:.35;cursor:not-allowed}.secondary{background:#263752;color:white}.scan{height:188px;border:1px dashed #426e78;border-radius:15px;display:grid;place-items:center;background:radial-gradient(circle,#174140,#0b1928 75%);margin:16px 0;position:relative;overflow:hidden}.scan svg{width:125px;height:150px}.scan.scanning:after{content:"";position:absolute;left:8%;width:84%;height:2px;background:#65e6b4;box-shadow:0 0 15px #65e6b4;animation:sweep .65s infinite alternate}@keyframes sweep{from{top:15%}to{top:85%}}.balance{font-size:36px;font-weight:700;margin:8px 0}.status{font-size:14px;min-height:24px;color:var(--mint)}.history{padding-left:20px;color:var(--muted);line-height:1.7;overflow-wrap:anywhere}.footer{font-size:13px;color:var(--muted);margin-top:22px}button:focus-visible,select:focus-visible,input:focus-visible{outline:2px solid white;outline-offset:3px}@media(max-width:660px){.grid{grid-template-columns:1fr}.panel{padding:20px}}
</style></head><body><main>
<header><div class="brand">Palm<span>Pay</span></div><div class="tag">SIMULATION MODE</div></header>
<h1>Payment at the palm of your hand.</h1><p>Explore the enrollment, matching and checkout workflow of a college biometric-payment prototype.</p>
<div class="notice"><strong>Safe demonstration:</strong> All palm identities are fictional. No camera, personal information, real biometrics, banking details or real money are collected. Recognition is simulated, not AI inference.</div>
<div class="grid">
<section class="panel"><div class="step">01 / ENROLL &amp; VERIFY</div><h2>Demo palm identity</h2>
<label for="enroll">Choose a fictional identity</label><select id="enroll"><option value="A">Sample palm A</option><option value="B">Sample palm B</option><option value="C">Sample palm C</option></select><button id="register">Enroll sample</button>
<div class="scan" id="scan"><svg viewBox="0 0 120 150" fill="none" stroke="#65e6b4" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-label="Illustrated palm"><path d="M37 137L27 107 13 84Q8 75 16 72Q22 69 31 81L37 88 31 40Q30 31 38 30Q45 30 47 41L53 73 50 19Q50 10 58 10Q66 10 67 20L69 70 74 27Q76 17 83 20Q90 22 88 31L84 75 93 43Q97 34 104 38Q110 42 106 51L98 100Q95 123 85 137Z"/><path d="M41 103Q57 84 86 91M46 112Q70 119 85 103M55 123L59 97" opacity=".7"/></svg></div>
<label for="sample">Choose palm sample to scan</label><select id="sample"><option value="A">Sample palm A</option><option value="B">Sample palm B</option><option value="C">Sample palm C</option></select><button id="verify" disabled>Simulate scan</button><p class="status" id="status" role="status" aria-live="polite">Enroll a sample to begin.</p>
</section>
<section class="panel"><div class="step">02 / CHECKOUT</div><h2>Demo wallet</h2><div class="balance" id="balance">₹1,000.00</div><p>Virtual credits only. No payment gateway is connected.</p><label for="amount">Payment amount (₹)</label><input id="amount" type="number" min="1" max="1000" step="0.01" value="100" inputmode="decimal"><button id="pay" disabled>Simulate payment</button><p id="receipt" class="status" role="status" aria-live="polite">Verify the enrolled sample to unlock checkout.</p><h2>Session history</h2><ul class="history" id="history"><li>No demo transactions yet.</li></ul><button id="reset" class="secondary">Reset demo</button></section>
</div><div class="footer">PalmPay educational prototype • Original project MIT licensed • Public demo state stays in this browser tab and disappears on reload.</div>
</main><script>
"use strict";
const $=id=>document.getElementById(id);let enrolled=null,verified=false,balance=100000,count=0,scanning=false;
const money=n=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR"}).format(n/100);
function refresh(){ $("balance").textContent=money(balance);$("pay").disabled=!verified||scanning;$("verify").disabled=!enrolled||scanning;$("register").disabled=scanning;$("sample").disabled=scanning;$("enroll").disabled=scanning;$("reset").disabled=scanning; }
$("register").onclick=()=>{enrolled=$("enroll").value;verified=false;$("status").textContent="Sample "+enrolled+" enrolled. Choose a sample to verify.";$("receipt").textContent="Verification required.";refresh();};
$("sample").onchange=()=>{verified=false;$("status").textContent="Sample changed. Scan again.";refresh();};
$("verify").onclick=()=>{if(!enrolled||scanning)return;verified=false;scanning=true;refresh();$("scan").classList.add("scanning");$("status").textContent="Simulating sample comparison…";setTimeout(()=>{verified=$("sample").value===enrolled;scanning=false;$("scan").classList.remove("scanning");$("status").textContent=verified?"Match accepted — fictional identity verified.":"Match rejected — sample does not match."; $("receipt").textContent=verified?"Checkout unlocked for one transaction.":"Verification required.";refresh();},800);};
$("pay").onclick=()=>{if(!verified)return;const a=Number($("amount").value),n=Math.round(a*100);if(!Number.isFinite(a)||n<100||n>balance||Math.abs(a*100-n)>0.0001){$("receipt").textContent="Enter a valid amount between ₹1 and the available balance.";return;}balance-=n;verified=false;count++;const id="DEMO-"+String(count).padStart(3,"0");$("receipt").textContent=id+" • "+money(n)+" simulated payment successful.";if(count===1)$("history").replaceChildren();const li=document.createElement("li");li.textContent=id+" — "+money(n)+" — Success";$("history").prepend(li);$("status").textContent="Scan again for another payment.";refresh();};
$("reset").onclick=()=>location.reload();refresh();
</script></body></html>"""

@app.get("/simulation")
def index():
    response = Response(PAGE, mimetype="text/html")
    response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Cache-Control"] = "no-store"
    return response

@app.get("/")
def live_palm():
    response = Response(render_template("live_palm_demo.html"), mimetype="text/html")
    response.headers["Permissions-Policy"] = "camera=(self), microphone=(), geolocation=()"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Cache-Control"] = "no-store"
    return response

@app.get("/health")
def health():
    return jsonify(status="ok", mode="local-camera-demo")
