import { useEffect, useMemo, useState } from "react";
import { useAuth } from "./AuthGate";
import { Activity, ArrowDownRight, ArrowUpRight, BarChart3, Bell, ChevronDown, CircleHelp, Clock3, Crown, History, LayoutDashboard, Menu, Settings, ShieldCheck, Sparkles, Wallet, X } from "lucide-react";

type Side = "UP" | "DOWN";
type Trade = { id:number; side:Side; stake:number; expiry:number; opened:number; closes:number; entry:number; status:"OPEN"|"WIN"|"LOSS"; payout:number };
const expiries = [5, 30, 60, 300];
const money = (n:number) => "₦" + n.toLocaleString("en-NG",{maximumFractionDigits:2});
const seed = Array.from({length:42},(_,i)=>50 + Math.sin(i*.55)*9 + Math.cos(i*.19)*5 + i*.16);

export default function App() {
  const { user, logout } = useAuth();
  const [balance,setBalance] = useState(10000);
  const [stake,setStake] = useState("500");
  const [expiry,setExpiry] = useState(30);
  const [asset,setAsset] = useState("EUR/USD");
  const [trades,setTrades] = useState<Trade[]>([]);
  const [auto,setAuto] = useState(false);
  const [now,setNow] = useState(Date.now());
  const [mobileMenu,setMobileMenu] = useState(false);
  const [notice,setNotice] = useState("Demo account ready");
  const [prices,setPrices] = useState(seed);
  const price = useMemo(()=> (1.0842 + (prices[prices.length-1]-50)*0.00012).toFixed(5),[prices]);
  const openCount = trades.filter(t=>t.status==="OPEN").length;
  const closed = trades.filter(t=>t.status!=="OPEN");
  const wins = closed.filter(t=>t.status==="WIN").length;

  useEffect(()=>{
    const id=window.setInterval(()=>{
      setNow(Date.now());
      setPrices(p=>[...p.slice(-59),p[p.length-1] + (Math.random()-.49)*2.1]);
    },1000);
    return ()=>window.clearInterval(id);
  },[]);

  useEffect(()=>{
    const due=trades.filter(t=>t.status==="OPEN" && now>=t.closes);
    if(due.length===0) return;
    const closingValue=prices[prices.length-1];
    const credit=due.reduce((sum,t)=>{
      const won=t.side==="UP" ? closingValue>t.entry : closingValue<t.entry;
      return sum+(won?t.stake*1.82:0);
    },0);
    setTrades(current=>current.map((t): Trade => {
      if(t.status!=="OPEN" || now<t.closes) return t;
      const won=t.side==="UP" ? closingValue>t.entry : closingValue<t.entry;
      const settledStatus: Trade["status"] = won ? "WIN" : "LOSS";
      return {...t,status:settledStatus,payout:won?t.stake*1.82:0};
    }));
    if(credit>0) setBalance(b=>b+credit);
  },[now,trades,prices]);

  useEffect(()=>{
    if(!auto) return;
    const id=window.setInterval(()=>placeTrade(Math.random()>.5?"UP":"DOWN",true),12000);
    return ()=>window.clearInterval(id);
  },[auto,stake,expiry]);

  function placeTrade(side:Side,isAuto=false){
    const amount=Number(stake);
    if(!Number.isFinite(amount)||amount<100){setNotice("Minimum demo stake is ₦100");return;}
    if(amount>balance){setNotice("Insufficient demo balance");return;}
    setBalance(b=>b-amount);
    setTrades(t=>[{id:Date.now()+Math.random(),side,stake:amount,expiry,opened:Date.now(),closes:Date.now()+expiry*1000,entry:prices[prices.length-1],status:"OPEN",payout:0},...t].slice(0,30));
    setNotice(isAuto?"Auto demo order opened":"Demo order opened");
  }
  function timeLeft(t:Trade){return Math.max(0,Math.ceil((t.closes-now)/1000));}
  const chartPoints=prices.map((v,i)=>`${(i/(prices.length-1))*700},${180-(v-35)*3.1}`).join(" ");
  const chartArea=`0,180 ${chartPoints} 700,180`;

  return <div className="app-shell">
    <aside className={`sidebar ${mobileMenu?"show":""}`}>
      <div className="brand"><div className="brand-mark">P</div><span>PASS<span className="gold">POINT</span></span><button className="mobile-close" onClick={()=>setMobileMenu(false)}><X size={18}/></button></div>
      <div className="account-tag"><span className="live-dot"/> DEMO ENVIRONMENT</div>
      <nav>
        <div className="nav-label">WORKSPACE</div>
        <a className="active"><LayoutDashboard size={18}/> Overview</a>
        <a onClick={()=>setNotice("Trade history is shown below")}><History size={18}/> Trade history</a>
        <a onClick={()=>setNotice("Wallet is simulated in this demo")}><Wallet size={18}/> Wallet</a>
        <div className="nav-label second">PREFERENCES</div>
        <a onClick={()=>setNotice("Settings module is coming next")}><Settings size={18}/> Settings</a>
        <a onClick={()=>setNotice("Help center is coming next")}><CircleHelp size={18}/> Help center</a>
      </nav>
      <div className="sidebar-bottom"><div className="secure"><ShieldCheck size={17}/><span>Demo mode safeguards<br/><small>No real funds connected</small></span></div><div className="user"><div className="avatar">P</div><div className="user-identity"><b>{user.displayName || user.email}</b><small>Authenticated account</small></div><button className="signout" onClick={()=>void logout()}>Sign out</button></div></div>
    </aside>
    {mobileMenu&&<div className="scrim" onClick={()=>setMobileMenu(false)}/>}
    <main className="main">
      <header className="topbar"><div className="top-left"><button className="menu-button" onClick={()=>setMobileMenu(true)}><Menu/></button><div><span className="eyebrow">TRADING TERMINAL</span><h1>Overview</h1></div></div><div className="top-actions"><div className="demo-pill"><span className="live-dot"/> DEMO ACCOUNT</div><button className="icon-btn" onClick={()=>setNotice("You're all caught up")}><Bell size={18}/></button><div className="top-avatar">P</div></div></header>
      <div className="content">
        <div className="welcome"><div><p className="eyebrow">SUNDAY, DECEMBER 27, 2026</p><h2>Trade with <span className="gold">clarity.</span></h2><p className="muted">Your digital options demo workspace.</p></div><div className="market-status"><span className="status-dot"/> SIMULATOR ACTIVE</div></div>
        <div className="stats-grid">
          <div className="stat-card balance-card"><div className="stat-head"><span>DEMO BALANCE</span><Wallet size={17}/></div><strong>{money(balance)}</strong><small><span className="gold">●</span> Simulated funds only</small></div>
          <div className="stat-card"><div className="stat-head"><span>OPEN POSITIONS</span><Activity size={17}/></div><strong>{openCount.toString().padStart(2,"0")}</strong><small>Currently active</small></div>
          <div className="stat-card"><div className="stat-head"><span>DEMO WIN RATE</span><BarChart3 size={17}/></div><strong>{closed.length?Math.round(wins/closed.length*100):0}%</strong><small>{closed.length} settled demo trades</small></div>
          <div className="stat-card"><div className="stat-head"><span>ACTIVE EXPIRY</span><Clock3 size={17}/></div><strong>{expiry<60?expiry+" sec":expiry/60+" min"}</strong><small>Selected duration</small></div>
        </div>
        <div className="workspace">
          <section className="panel chart-panel">
            <div className="panel-head"><div><span className="eyebrow">MARKET VIEW · SIMULATED FEED</span><h3>{asset} <span className="pair-tag">Digital</span></h3></div><select value={asset} onChange={e=>setAsset(e.target.value)}><option>EUR/USD</option><option>GBP/USD</option><option>USD/JPY</option><option>BTC/USD</option><option>GOLD</option></select></div>
            <div className="price-line"><strong>{price}</strong><span className="positive">+0.00124 (0.11%)</span></div>
            <div className="chart-wrap"><div className="chart-labels"><span>1.0860</span><span>1.0850</span><span>1.0840</span><span>1.0830</span></div><svg viewBox="0 0 700 190" preserveAspectRatio="none" className="chart"><defs><linearGradient id="goldFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#d8ad52" stopOpacity=".28"/><stop offset="100%" stopColor="#d8ad52" stopOpacity="0"/></linearGradient></defs>{[35,80,125,170].map(y=><line key={y} x1="0" x2="700" y1={y} y2={y} stroke="#272727" strokeDasharray="4 5"/>)}<polygon points={chartArea} fill="url(#goldFill)"/><polyline points={chartPoints} fill="none" stroke="#d8ad52" strokeWidth="2.4" vectorEffect="non-scaling-stroke"/></svg></div>
            <div className="chart-foot"><span>Illustrative price movement</span><span>Updated just now · Not live market data</span></div>
            <div className="feed-warning"><Activity size={15}/> This chart uses generated demo values. Connect a verified market-data provider for live prices.</div>
          </section>
          <section className="panel order-panel">
            <div className="panel-head"><div><span className="eyebrow">ORDER TICKET</span><h3>Place a trade</h3></div><span className="demo-mini">DEMO</span></div>
            <label>Investment amount</label><div className="stake-input"><span>₦</span><input type="number" min="100" value={stake} onChange={e=>setStake(e.target.value)}/></div><div className="quick-stakes">{[500,1000,2000,5000].map(v=><button key={v} className={Number(stake)===v?"chosen":""} onClick={()=>setStake(String(v))}>{v.toLocaleString()}</button>)}</div>
            <label>Expiry time</label><div className="expiry-grid">{expiries.map(v=><button key={v} className={expiry===v?"chosen":""} onClick={()=>setExpiry(v)}>{v<60?v+"s":v/60+"m"}</button>)}</div>
            <div className="payout-row"><span>Potential demo return</span><b>{money(Number(stake||0)*1.82)}</b></div><div className="payout-note">Illustrative 82% return · Not a broker quote</div>
            <div className="trade-buttons"><button className="up-btn" onClick={()=>placeTrade("UP")}><ArrowUpRight size={18}/> HIGHER</button><button className="down-btn" onClick={()=>placeTrade("DOWN")}><ArrowDownRight size={18}/> LOWER</button></div>
            <div className="auto-row"><div><b><Sparkles size={15}/> Auto demo test</b><small>Random demo orders every 12 seconds · Not AI</small></div><button className={`switch ${auto?"on":""}`} onClick={()=>setAuto(v=>!v)} aria-label="Toggle auto demo"><span/></button></div>
            <p className="notice">{notice}</p>
          </section>
        </div>
        <section className="panel history-panel"><div className="panel-head"><div><span className="eyebrow">ACTIVITY</span><h3>Recent positions</h3></div><span className="history-count">{trades.length} records</span></div>
          {trades.length===0?<div className="empty"><div className="empty-icon"><History size={22}/></div><b>No positions yet</b><span>Your demo trades will appear here.</span></div>:<div className="table-scroll"><table><thead><tr><th>ASSET</th><th>POSITION</th><th>INVESTMENT</th><th>EXPIRY</th><th>STATUS</th><th>RETURN</th></tr></thead><tbody>{trades.slice(0,8).map(t=><tr key={t.id}><td>{asset}</td><td><span className={t.side==="UP"?"side-up":"side-down"}>{t.side}</span></td><td>{money(t.stake)}</td><td>{t.expiry<60?t.expiry+" sec":t.expiry/60+" min"}</td><td>{t.status==="OPEN"?<span className="status-open">OPEN · {timeLeft(t)}s</span>:<span className={t.status==="WIN"?"status-win":"status-loss"}>{t.status}</span>}</td><td className={t.status==="WIN"?"positive":t.status==="LOSS"?"negative":""}>{t.status==="OPEN"?"—":t.status==="WIN"?"+"+money(t.payout):money(0)}</td></tr>)}</tbody></table></div>}
        </section>
        <footer><span>© 2026 PASSPOINT</span><span><ShieldCheck size={13}/> DEMO ONLY · No real-money trading</span></footer>
      </div>
    </main>
  </div>;
}
