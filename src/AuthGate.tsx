import { FormEvent, ReactNode, createContext, useContext, useEffect, useState } from "react";
import { LockKeyhole, Mail, UserRound, ShieldCheck } from "lucide-react";
import "./auth.css";

type AuthUser = { id:string; email:string; displayName:string };
type AuthContextValue = { user:AuthUser; logout:()=>Promise<void> };
const AuthContext = createContext<AuthContextValue | null>(null);
export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthGate");
  return value;
}

export default function AuthGate({children}:{children:ReactNode}) {
  const [user,setUser] = useState<AuthUser|null>(null);
  const [checking,setChecking] = useState(true);
  const [register,setRegister] = useState(false);
  const [displayName,setDisplayName] = useState("");
  const [email,setEmail] = useState("");
  const [password,setPassword] = useState("");
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");

  async function refresh() {
    setChecking(true);
    try {
      const response = await fetch("/api/me",{credentials:"same-origin"});
      if(response.ok) {
        const data = await response.json();
        setUser(data.user);
      } else setUser(null);
      setError("");
    } catch {
      setUser(null);
      setError("PASSPOINT's backend is not reachable yet. Please try again shortly.");
    } finally { setChecking(false); }
  }
  useEffect(()=>{ void refresh(); },[]);

  async function submit(event:FormEvent) {
    event.preventDefault();
    setBusy(true); setError("");
    try {
      const response = await fetch(register?"/api/auth/register":"/api/auth/login",{
        method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},
        body:JSON.stringify({email,password,displayName})
      });
      const data = await response.json();
      if(!response.ok) throw new Error(data.error || "Authentication failed.");
      setUser(data.user);
      setPassword("");
    } catch(e) {
      setError(e instanceof Error?e.message:"Unable to connect. Please try again.");
    } finally { setBusy(false); }
  }
  async function logout() {
    try { await fetch("/api/auth/logout",{method:"POST",credentials:"same-origin"}); }
    finally { setUser(null); setPassword(""); }
  }

  if(checking) return <div className="auth-loading"><div className="auth-brand-mark">P</div><span>Connecting to PASSPOINT securely…</span></div>;
  if(user) return <AuthContext.Provider value={{user,logout}}>{children}</AuthContext.Provider>;

  return <div className="auth-screen">
    <div className="auth-card">
      <div className="auth-brand"><div className="auth-brand-mark">P</div><span>PASS<span>POINT</span></span></div>
      <div className="auth-kicker">DIGITAL OPTIONS PLATFORM</div>
      <h1>{register?"Create your account":"Welcome back."}</h1>
      <p className="auth-subtitle">{register?"Create a secure account to access your PASSPOINT demo workspace.":"Sign in to continue to your PASSPOINT demo workspace."}</p>
      <form onSubmit={submit}>
        {register&&<label className="auth-field"><span>Display name</span><div><UserRound size={17}/><input value={displayName} onChange={e=>setDisplayName(e.target.value)} placeholder="Your name" maxLength={80} autoComplete="name"/></div></label>}
        <label className="auth-field"><span>Email address</span><div><Mail size={17}/><input type="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email"/></div></label>
        <label className="auth-field"><span>Password</span><div><LockKeyhole size={17}/><input type="password" required minLength={10} maxLength={128} value={password} onChange={e=>setPassword(e.target.value)} placeholder="At least 10 characters" autoComplete={register?"new-password":"current-password"}/></div></label>
        {error&&<div className="auth-error" role="alert">{error}</div>}
        <button className="auth-submit" disabled={busy}>{busy?"Please wait…":register?"Create account":"Sign in"}</button>
      </form>
      <button className="auth-switch" onClick={()=>{setRegister(v=>!v);setError("");}}>{register?"Already have an account? Sign in":"New to PASSPOINT? Create an account"}</button>
      <div className="auth-security"><ShieldCheck size={15}/> Secure session · HttpOnly cookie · Demo mode only</div>
      <div className="auth-disclaimer">Digital options involve substantial risk. This version uses simulated funds only and does not execute real trades.</div>
    </div>
  </div>;
}
