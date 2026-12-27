const root = document.querySelector("#app");
const money = n => new Intl.NumberFormat("en-NG", { style:"currency", currency:"NGN", maximumFractionDigits:2 }).format(n);
let user = null;
let balance = 10000;
let trades = [];
let selectedExpiry = 30;
let selectedAsset = "EUR/USD";
let chartValues = Array.from({length:48}, (_,i) => 50 + Math.sin(i/4)*5 + Math.cos(i/7)*3);
let timer = null;

function escapeHtml(value="") {
  return String(value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}
async function api(path, options={}) {
  const response = await fetch(path, { credentials:"same-origin", ...options, headers:{ "content-type":"application/json", ...(options.headers||{}) } });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
  return data;
}
function authView(mode="login", message="") {
  const registering = mode === "register";
  root.innerHTML = `
    <main class="auth-shell">
      <section class="auth-card">
        <div class="brand"><span class="mark">P</span><span>PASS<span class="gold">POINT</span></span></div>
        <p class="eyebrow">DIGITAL OPTIONS WORKSPACE</p>
        <h1>${registering ? "Create your account" : "Welcome back"}</h1>
        <p class="muted">Secure access to your demo trading workspace.</p>
        <form id="auth-form">
          ${registering ? '<label>Display name<input name="displayName" maxlength="80" placeholder="Your name" required></label>' : ""}
          <label>Email address<input name="email" type="email" autocomplete="email" placeholder="you@example.com" required></label>
          <label>Password<input name="password" type="password" minlength="10" maxlength="128" autocomplete="${registering?"new-password":"current-password"}" placeholder="At least 10 characters" required></label>
          <button class="primary" type="submit">${registering?"Create demo account":"Sign in"}</button>
        </form>
        <p class="message" id="message" role="status">${escapeHtml(message)}</p>
        <p class="switch-auth">${registering?"Already have an account?":"New to PASSPOINT?"} <button id="switch-mode" class="text-button">${registering?"Sign in":"Create account"}</button></p>
        <p class="fineprint">DEMO ONLY · No deposits · No real-money trading</p>
      </section>
    </main>`;
  document.querySelector("#switch-mode").addEventListener("click", () => authView(registering?"login":"register"));
  document.querySelector("#auth-form").addEventListener("submit", async event => {
    event.preventDefault();
    const button = event.currentTarget.querySelector("button[type=submit]");
    const message = document.querySelector("#message");
    button.disabled = true; button.textContent = "Please wait…"; message.textContent = "";
    const form = new FormData(event.currentTarget);
    const payload = Object.fromEntries(form.entries());
    try {
      await api(registering?"/api/auth/register":"/api/auth/login", { method:"POST", body:JSON.stringify(payload) });
      await loadSession();
    } catch(error) {
      message.textContent = error.message;
      button.disabled = false; button.textContent = registering?"Create demo account":"Sign in";
    }
  });
}
function chartMarkup() {
  const min = Math.min(...chartValues)-2, max = Math.max(...chartValues)+2;
  const points = chartValues.map((v,i)=>`${i*700/(chartValues.length-1)},${165-(v-min)/(max-min)*145}`).join(" ");
  return `<svg viewBox="0 0 700 180" preserveAspectRatio="none" class="chart" aria-label="Illustrative simulated price chart">
    <defs><linearGradient id="fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d7ad58" stop-opacity=".3"/><stop offset="1" stop-color="#d7ad58" stop-opacity="0"/></linearGradient></defs>
    <path d="M0 35H700 M0 80H700 M0 125H700 M0 170H700" stroke="#292929" stroke-dasharray="4 5"/>
    <polygon points="0,180 ${points} 700,180" fill="url(#fill)"/>
    <polyline points="${points}" fill="none" stroke="#d7ad58" stroke-width="2.5" vector-effect="non-scaling-stroke"/>
  </svg>`;
}
function dashboard() {
  root.innerHTML = `
    <div class="layout">
      <aside class="sidebar">
        <div class="brand"><span class="mark">P</span><span>PASS<span class="gold">POINT</span></span></div>
        <div class="demo-label"><i></i> DEMO ENVIRONMENT</div>
        <div class="nav-caption">WORKSPACE</div><div class="nav-item active">▦ &nbsp; Overview</div>
        <div class="nav-caption">ACCOUNT</div><div class="nav-item">◈ &nbsp; Demo wallet</div>
        <div class="side-bottom"><div class="safe">♧ &nbsp; Demo safeguards<br><small>No real funds connected</small></div><div class="profile"><span class="avatar">P</span><span><b>${escapeHtml(user?.displayName || user?.email || "Trader")}</b><small>Authenticated account</small></span></div><button id="logout" class="logout">Sign out</button></div>
      </aside>
      <main class="main">
        <header class="topbar"><div><p class="eyebrow">TRADING TERMINAL</p><h1>Overview</h1></div><span class="pill"><i></i> DEMO ACCOUNT</span></header>
        <section class="welcome"><div><p class="eyebrow">YOUR DIGITAL OPTIONS WORKSPACE</p><h2>Trade with <span class="gold">clarity.</span></h2><p class="muted">Explore the interface using simulated funds and illustrative prices.</p></div><span class="sim-status">● SIMULATOR ACTIVE</span></section>
        <section class="stats">
          <article class="stat balance"><small>DEMO BALANCE</small><strong id="balance">${money(balance)}</strong><span>Simulated funds only</span></article>
          <article class="stat"><small>OPEN POSITIONS</small><strong id="open-count">0</strong><span>Currently active</span></article>
          <article class="stat"><small>SETTLED TRADES</small><strong id="settled-count">0</strong><span>Demo activity</span></article>
        </section>
        <section class="workspace">
          <article class="panel market">
            <div class="panel-head"><div><small>MARKET VIEW · SIMULATED FEED</small><h3><select id="asset"><option>EUR/USD</option><option>GBP/USD</option><option>USD/JPY</option><option>BTC/USD</option><option>GOLD</option></select></h3></div><span class="tag">DEMO</span></div>
            <div class="quote" id="quote">1.08420 <span>ILLUSTRATIVE</span></div>
            <div class="chart-area">${chartMarkup()}</div>
            <div class="chart-foot"><span>Generated demo movement</span><span>Not live market data</span></div>
            <div class="notice">ⓘ This chart is simulated. It is not an executable market quote.</div>
          </article>
          <article class="panel ticket">
            <div class="panel-head"><div><small>ORDER TICKET</small><h3>Place a demo trade</h3></div><span class="tag">DEMO</span></div>
            <label>Investment amount (NGN)<input id="stake" type="number" min="100" step="100" value="500"></label>
            <label>Expiry time<select id="expiry"><option value="5">5 seconds</option><option value="30" selected>30 seconds</option><option value="60">1 minute</option><option value="300">5 minutes</option></select></label>
            <div class="return-row"><span>Illustrative return if correct</span><b id="potential">${money(910)}</b></div>
            <div class="trade-actions"><button id="higher" class="higher">↗ HIGHER</button><button id="lower" class="lower">↘ LOWER</button></div>
            <p id="trade-message" class="message" role="status">Demo account ready.</p>
          </article>
        </section>
        <section class="panel history"><div class="panel-head"><div><small>ACTIVITY</small><h3>Recent demo positions</h3></div></div><div id="trade-list" class="empty">No demo trades yet. Place a practice order to see it here.</div></section>
        <footer>© PASSPOINT · DEMO ONLY · No real-money trading</footer>
      </main>
    </div>`;
  document.querySelector("#logout").addEventListener("click", async()=>{ try{await api("/api/auth/logout",{method:"POST",body:"{}"});}catch{} user=null; stopMarket(); authView(); });
  document.querySelector("#asset").addEventListener("change",e=>{selectedAsset=e.target.value; updateQuote();});
  document.querySelector("#expiry").addEventListener("change",e=>{selectedExpiry=Number(e.target.value);});
  document.querySelector("#stake").addEventListener("input",updatePotential);
  document.querySelector("#higher").addEventListener("click",()=>placeDemo("HIGHER"));
  document.querySelector("#lower").addEventListener("click",()=>placeDemo("LOWER"));
  updatePotential(); renderTrades(); startMarket();
}
function updatePotential(){ const n=Number(document.querySelector("#stake")?.value||0); const el=document.querySelector("#potential"); if(el)el.textContent=money(n*1.82); }
function updateQuote(){ const el=document.querySelector("#quote"); if(el)el.innerHTML=(1.0842+(chartValues.at(-1)-50)*.00012).toFixed(5)+` <span>${escapeHtml(selectedAsset)} · SIMULATED</span>`; }
function startMarket(){ stopMarket(); timer=setInterval(()=>{chartValues=[...chartValues.slice(-47),chartValues.at(-1)+(Math.random()-.49)*1.4]; const area=document.querySelector(".chart-area");if(area)area.innerHTML=chartMarkup();updateQuote();settleTrades();},1000); }
function stopMarket(){if(timer){clearInterval(timer);timer=null;}}
function placeDemo(direction){
  const input=document.querySelector("#stake"); const amount=Number(input.value);
  const message=document.querySelector("#trade-message");
  if(!Number.isFinite(amount)||amount<100){message.textContent="Minimum demo stake is ₦100.";return;}
  if(amount>balance){message.textContent="Insufficient demo balance.";return;}
  balance-=amount;
  trades.unshift({id:crypto.randomUUID(),asset:selectedAsset,direction,stake:amount,expiry:selectedExpiry,entry:chartValues.at(-1),closes:Date.now()+selectedExpiry*1000,status:"OPEN",payout:0});
  message.textContent="Demo position opened. No real funds are involved.";
  renderTrades();
}
function settleTrades(){
  let changed=false;
  for(const trade of trades){
    if(trade.status!=="OPEN"||Date.now()<trade.closes)continue;
    const exit=chartValues.at(-1); const won=trade.direction==="HIGHER"?exit>trade.entry:exit<trade.entry;
    trade.status=won?"WIN":"LOSS"; trade.payout=won?trade.stake*1.82:0; balance+=trade.payout; changed=true;
  }
  if(changed)renderTrades();
}
function renderTrades(){
  const balanceEl=document.querySelector("#balance");if(balanceEl)balanceEl.textContent=money(balance);
  const open=trades.filter(t=>t.status==="OPEN").length;
  const openEl=document.querySelector("#open-count");if(openEl)openEl.textContent=open;
  const settledEl=document.querySelector("#settled-count");if(settledEl)settledEl.textContent=trades.filter(t=>t.status!=="OPEN").length;
  const list=document.querySelector("#trade-list");if(!list)return;
  if(!trades.length){list.className="empty";list.textContent="No demo trades yet. Place a practice order to see it here.";return;}
  list.className="trade-list";
  list.innerHTML=trades.slice(0,12).map(t=>`<div class="trade-row"><b>${escapeHtml(t.asset)} · ${t.direction}</b><span>${money(t.stake)}</span><span class="state ${t.status.toLowerCase()}">${t.status}</span><strong>${t.status==="OPEN"?"Pending":t.status==="WIN"?"+"+money(t.payout):money(0)}</strong></div>`).join("");
}
async function loadSession(){
  try{
    const data=await api("/api/me");
    user=data.user;
    if(data.demoWallet?.balanceMinorUnits!=null)balance=data.demoWallet.balanceMinorUnits/100;
    dashboard();
  }catch{authView();}
}
loadSession();
