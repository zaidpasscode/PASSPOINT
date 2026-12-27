const SESSION_COOKIE = "__Host-passpoint_session";
const SESSION_DAYS = 7;
// Cloudflare Workers WebCrypto rejects PBKDF2 iteration counts above 100000.
// Persist this exact value per account so login derives with the same work factor.
const PBKDF2_ITERATIONS = 100000;
const SUPPORTED_PROVIDERS = new Set(["MT5"]);
function json(data,status=200,headers={}){return new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store",...headers}})}
function randomToken(bytes=32){const v=crypto.getRandomValues(new Uint8Array(bytes));return btoa(String.fromCharCode(...v)).replaceAll("+","-").replaceAll("/","_").replaceAll("=","")}
function hex(bytes){return [...new Uint8Array(bytes)].map(b=>b.toString(16).padStart(2,"0")).join("")}
async function digest(v){return hex(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(v)))}
async function passwordHash(password,salt,iterations=PBKDF2_ITERATIONS){const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(password),"PBKDF2",false,["deriveBits"]);return hex(await crypto.subtle.deriveBits({name:"PBKDF2",hash:"SHA-256",salt:new TextEncoder().encode(salt),iterations},key,256))}
function cookieValue(request){for(const p of (request.headers.get("cookie")||"").split(";")){const [k,...v]=p.trim().split("=");if(k===SESSION_COOKIE)return v.join("=")}return null}
function cookie(token,maxAge=SESSION_DAYS*86400){return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`}
async function body(request){try{return await request.json()}catch{return null}}
const emailOk=v=>typeof v==="string"&&v.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
const passwordOk=v=>typeof v==="string"&&v.length>=10&&v.length<=128;
async function issueSession(db,userId){const token=randomToken(),hash=await digest(token);await db.prepare("INSERT INTO auth_sessions(id,user_id,token_hash,expires_at) VALUES(?,?,?,?)").bind(crypto.randomUUID(),userId,hash,new Date(Date.now()+SESSION_DAYS*86400000).toISOString()).run();return token}
async function getUser(request,env){const token=cookieValue(request);if(!token)return null;const row=await env.DB.prepare("SELECT p.id,p.email,p.display_name,s.id session_id FROM auth_sessions s JOIN user_profiles p ON p.id=s.user_id WHERE s.token_hash=? AND s.expires_at>? LIMIT 1").bind(await digest(token),new Date().toISOString()).first();if(!row)return null;return{id:row.id,email:row.email,displayName:row.display_name||""}}
async function auth(request,env,register){
 const b=await body(request);
 if(!b)return json({error:"Send valid JSON."},400);
 const email=typeof b.email==="string"?b.email.trim().toLowerCase():"";
 if(!emailOk(email)||!passwordOk(b.password))return json({error:"Enter a valid email and a password of 10–128 characters."},400);
 if(register){
  const displayName=typeof b.displayName==="string"?b.displayName.trim().slice(0,80):"";
  if(!displayName)return json({error:"Enter your name."},400);
  const exists=await env.DB.prepare("SELECT id FROM user_profiles WHERE email=?").bind(email).first();
  if(exists)return json({error:"An account with this email already exists. Sign in instead."},409);
  const id=crypto.randomUUID(),salt=randomToken(16),hash=await passwordHash(b.password,salt),token=randomToken(),tokenHash=await digest(token);
  try{
   await env.DB.batch([
    env.DB.prepare("INSERT INTO user_profiles(id,email,display_name) VALUES(?,?,?)").bind(id,email,displayName),
    env.DB.prepare("INSERT INTO user_credentials(user_id,password_hash,password_salt,password_iterations) VALUES(?,?,?,?)").bind(id,hash,salt,PBKDF2_ITERATIONS),
    env.DB.prepare("INSERT INTO auth_sessions(id,user_id,token_hash,expires_at) VALUES(?,?,?,?)").bind(crypto.randomUUID(),id,tokenHash,new Date(Date.now()+SESSION_DAYS*86400000).toISOString())
   ]);
   return json({user:{id,email,displayName}},201,{"set-cookie":cookie(token)});
  }catch(error){
   console.error("PASSPOINT registration failed:",error?.message||"unknown database error");
   const duplicate=await env.DB.prepare("SELECT id FROM user_profiles WHERE email=?").bind(email).first().catch(()=>null);
   if(duplicate)return json({error:"An account with this email already exists. Sign in instead."},409);
   return json({error:"We couldn't create your account right now. Please try again shortly."},500);
  }
 }
 const row=await env.DB.prepare("SELECT p.id,p.email,p.display_name,c.password_hash,c.password_salt,c.password_iterations FROM user_profiles p JOIN user_credentials c ON c.user_id=p.id WHERE p.email=? LIMIT 1").bind(email).first();
 if(!row)return json({error:"Invalid email or password."},401);
 if(await passwordHash(b.password,row.password_salt,row.password_iterations)!==row.password_hash)return json({error:"Invalid email or password."},401);
 const token=await issueSession(env.DB,row.id);
 return json({user:{id:row.id,email:row.email,displayName:row.display_name||""}},200,{"set-cookie":cookie(token)});
}
async function brokerConnections(request,env,user){
 if(request.method==="GET"){
  const result=await env.DB.prepare("SELECT id,provider,label,environment,external_account_id,server_name,status,permissions_json,created_at,updated_at FROM broker_connections WHERE user_id=? ORDER BY created_at DESC").bind(user.id).all();
  return json({connections:result.results||[],live_execution_enabled:false});
 }
 if(request.method==="POST"){
  const b=await body(request);if(!b)return json({error:"Send valid JSON."},400);
  const provider=typeof b.provider==="string"?b.provider.trim().toUpperCase():"";
  const label=typeof b.label==="string"?b.label.trim().slice(0,80):"";
  const environment=typeof b.environment==="string"?b.environment.trim().toUpperCase():"";
  const externalAccountId=typeof b.externalAccountId==="string"?b.externalAccountId.trim().slice(0,120):null;
  const serverName=typeof b.serverName==="string"?b.serverName.trim().slice(0,120):null;
  if(!SUPPORTED_PROVIDERS.has(provider))return json({error:"Only the MT5 connector is currently in the integration foundation."},400);
  if(!label||!["DEMO","LIVE"].includes(environment))return json({error:"Provide a connection label and choose DEMO or LIVE."},400);
  if(externalAccountId!==null&&externalAccountId.length===0)return json({error:"Account ID cannot be empty."},400);
  const id=crypto.randomUUID();
  try{
   await env.DB.prepare("INSERT INTO broker_connections(id,user_id,provider,label,environment,external_account_id,server_name,status,permissions_json) VALUES(?,?,?,?,?,?,?,'PENDING',?)").bind(id,user.id,provider,label,environment,externalAccountId,serverName,JSON.stringify({read_account:false,read_market_data:false,place_orders:false})).run();
  }catch{return json({error:"Could not save this connection. Check whether it already exists and try again."},409)}
  return json({connection:{id,provider,label,environment,externalAccountId,serverName,status:"PENDING"},live_execution_enabled:false,message:"Connection profile saved only. No broker has been authenticated and no orders can be placed."},201);
 }
 return json({error:"Method not allowed."},405);
}
export default {async fetch(request,env){const url=new URL(request.url);if(request.method==="OPTIONS")return new Response(null,{status:204,headers:{"allow":"GET, POST, DELETE, OPTIONS","access-control-allow-methods":"GET, POST, DELETE, OPTIONS","access-control-allow-headers":"content-type"}});if(url.pathname==="/api/health"&&request.method==="GET"){try{await env.DB.prepare("SELECT 1").first();return json({status:"ok",service:"PASSPOINT API",database:"connected",mode:"hybrid-integration-foundation",liveTradingEnabled:false})}catch{return json({status:"degraded",database:"unavailable"},503)}}
 if(request.method!=="GET"&&request.method!=="POST"&&request.method!=="DELETE")return json({error:"Method not allowed."},405);
 if(url.pathname==="/api/auth/register"&&request.method==="POST")return auth(request,env,true);
 if(url.pathname==="/api/auth/login"&&request.method==="POST")return auth(request,env,false);
 if(url.pathname==="/api/auth/logout"&&request.method==="POST"){const token=cookieValue(request);if(token)await env.DB.prepare("DELETE FROM auth_sessions WHERE token_hash=?").bind(await digest(token)).run();return json({message:"Signed out."},200,{"set-cookie":cookie("",0)})}
 if(url.pathname==="/api/me"&&request.method==="GET"){const user=await getUser(request,env);if(!user)return json({error:"Authentication required."},401);return json({user})}
 if(url.pathname==="/api/broker-connections"){const user=await getUser(request,env);if(!user)return json({error:"Authentication required."},401);return brokerConnections(request,env,user)}
 const match=url.pathname.match(/^\/api\/broker-connections\/([0-9a-f-]{36})$/i);
 if(match&&request.method==="DELETE"){const user=await getUser(request,env);if(!user)return json({error:"Authentication required."},401);const result=await env.DB.prepare("DELETE FROM broker_connections WHERE id=? AND user_id=?").bind(match[1],user.id).run();if(!result.meta?.changes)return json({error:"Connection not found."},404);return json({deleted:true,id:match[1]})}
 return json({error:"Not found."},404)}};
