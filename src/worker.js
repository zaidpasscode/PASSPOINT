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

const PUBLIC_MARKET_PROVIDERS = new Set(["BINANCE","BYBIT","OKX","KRAKEN","COINBASE_EXCHANGE"]);
function validMarketSymbol(value) {
 if(typeof value!=="string")return null;
 const symbol=value.trim().toUpperCase();
 if(!symbol||symbol.length>40||!/^[A-Z0-9._-]+$/.test(symbol))return null;
 return symbol;
}
function positivePrice(value) {
 const number=Number(value);
 return Number.isFinite(number)&&number>0?String(value):null;
}
async function publicTicker(request) {
 const url=new URL(request.url);
 const provider=(url.searchParams.get("provider")||"").toUpperCase();
 const symbol=validMarketSymbol(url.searchParams.get("symbol"));
 if(!PUBLIC_MARKET_PROVIDERS.has(provider))return json({error:"Unsupported public market-data provider."},400);
 if(!symbol)return json({error:"A valid provider-native symbol is required."},400);
 const encoded=encodeURIComponent(symbol);
 let endpoint="",parse;
 if(provider==="BINANCE"){
  endpoint="https://api.binance.com/api/v3/ticker/24hr?symbol="+encoded;
  parse=d=>({price:d.lastPrice,bid:d.bidPrice,ask:d.askPrice,timestamp:d.closeTime});
 }else if(provider==="BYBIT"){
  endpoint="https://api.bybit.com/v5/market/tickers?category=spot&symbol="+encoded;
  parse=d=>{const row=d?.result?.list?.[0];if(d?.retCode!==0||!row)throw new Error("No Bybit Spot ticker for this symbol.");return{price:row.lastPrice,bid:row.bid1Price,ask:row.ask1Price,timestamp:d.time||row.ts};};
 }else if(provider==="OKX"){
  endpoint="https://www.okx.com/api/v5/market/ticker?instId="+encoded;
  parse=d=>{const row=d?.data?.[0];if(d?.code!=="0"||!row)throw new Error("No OKX ticker for this instrument.");return{price:row.last,bid:row.bidPx,ask:row.askPx,timestamp:row.ts};};
 }else if(provider==="KRAKEN"){
  endpoint="https://api.kraken.com/0/public/Ticker?pair="+encoded;
  parse=d=>{const row=Object.values(d?.result||{})[0];if((d?.error||[]).length||!row)throw new Error("No Kraken ticker for this pair identifier.");return{price:row.c?.[0],bid:row.b?.[0],ask:row.a?.[0],timestamp:null};};
 }else{
  endpoint="https://api.exchange.coinbase.com/products/"+encoded+"/ticker";
  parse=d=>({price:d.price,bid:d.bid,ask:d.ask,timestamp:d.time?Date.parse(d.time):null});
 }
 try{
  const response=await fetch(endpoint,{headers:{"accept":"application/json","user-agent":"PASSPOINT-AI/1.0"},cf:{cacheTtl:2,cacheEverything:true}});
  if(!response.ok)return json({error:"Market-data provider returned HTTP "+response.status,provider,symbol},502);
  const payload=await response.json();
  const quote=parse(payload);
  const price=positivePrice(quote.price),bid=quote.bid==null?null:positivePrice(quote.bid),ask=quote.ask==null?null:positivePrice(quote.ask);
  if(!price||(quote.bid!=null&&!bid)||(quote.ask!=null&&!ask))return json({error:"Provider returned invalid market prices.",provider,symbol},502);
  const timestamp=quote.timestamp==null?null:Number(quote.timestamp);
  if(timestamp!==null&&(!Number.isFinite(timestamp)||timestamp<=0))return json({error:"Provider returned an invalid timestamp.",provider,symbol},502);
  return json({provider:provider.toLowerCase(),product:"spot",symbol,price,bid,ask,timestamp_ms:timestamp,source:"official public exchange REST API",received_at:new Date().toISOString(),live_execution_enabled:false});
 }catch(error){
  return json({error:error instanceof Error?error.message:"Market-data request failed.",provider:provider.toLowerCase(),symbol},502);
 }
}


const CANDLE_INTERVALS = {
 "1m":{binance:"1m",bybit:"1",okx:"1m",kraken:1,coinbase:60},
 "5m":{binance:"5m",bybit:"5",okx:"5m",kraken:5,coinbase:300},
 "15m":{binance:"15m",bybit:"15",okx:"15m",kraken:15,coinbase:900},
 "30m":{binance:"30m",bybit:"30",okx:"30m",kraken:30,coinbase:null},
 "1h":{binance:"1h",bybit:"60",okx:"1H",kraken:60,coinbase:3600},
 "4h":{binance:"4h",bybit:"240",okx:"4H",kraken:240,coinbase:21600},
 "1d":{binance:"1d",bybit:"D",okx:"1D",kraken:1440,coinbase:86400}
};
function validCandle(row) {
 const values=[row.timestamp,row.open,row.high,row.low,row.close,row.volume].map(Number);
 const [timestamp,open,high,low,close,volume]=values;
 return Number.isFinite(timestamp)&&timestamp>0&&[open,high,low,close].every(v=>Number.isFinite(v)&&v>0)&&Number.isFinite(volume)&&volume>=0&&high>=Math.max(open,close,low)&&low<=Math.min(open,close,high);
}
async function publicCandles(request) {
 const url=new URL(request.url);
 const provider=(url.searchParams.get("provider")||"").toUpperCase();
 const symbol=validMarketSymbol(url.searchParams.get("symbol"));
 const interval=url.searchParams.get("interval")||"1m";
 const limitRaw=Number(url.searchParams.get("limit")||200);
 const limit=Number.isInteger(limitRaw)?Math.min(300,Math.max(100,limitRaw)):0;
 const map=CANDLE_INTERVALS[interval];
 if(!PUBLIC_MARKET_PROVIDERS.has(provider))return json({error:"Unsupported public market-data provider."},400);
 if(!symbol)return json({error:"A valid provider-native symbol is required."},400);
 if(!map||!limit)return json({error:"Use a supported interval and a limit from 100 to 300."},400);
 if(provider==="COINBASE_EXCHANGE"&&map.coinbase===null)return json({error:"Coinbase does not support this candle interval."},400);
 const encoded=encodeURIComponent(symbol);
 let endpoint="",normalize;
 if(provider==="BINANCE"){
  endpoint="https://api.binance.com/api/v3/klines?symbol="+encoded+"&interval="+map.binance+"&limit="+limit;
  normalize=rows=>rows.map(r=>({timestamp:Number(r[0]),open:r[1],high:r[2],low:r[3],close:r[4],volume:r[5]}));
 }else if(provider==="BYBIT"){
  endpoint="https://api.bybit.com/v5/market/kline?category=spot&symbol="+encoded+"&interval="+map.bybit+"&limit="+limit;
  normalize=d=>{if(d?.retCode!==0||!Array.isArray(d?.result?.list))throw new Error("Bybit returned no candle data.");return d.result.list.map(r=>({timestamp:Number(r[0]),open:r[1],high:r[2],low:r[3],close:r[4],volume:r[5]}));};
 }else if(provider==="OKX"){
  endpoint="https://www.okx.com/api/v5/market/candles?instId="+encoded+"&bar="+map.okx+"&limit="+limit;
  normalize=d=>{if(d?.code!=="0"||!Array.isArray(d?.data))throw new Error("OKX returned no candle data.");return d.data.map(r=>({timestamp:Number(r[0]),open:r[1],high:r[2],low:r[3],close:r[4],volume:r[5]}));};
 }else if(provider==="KRAKEN"){
  endpoint="https://api.kraken.com/0/public/OHLC?pair="+encoded+"&interval="+map.kraken;
  normalize=d=>{const rows=Object.values(d?.result||{}).find(Array.isArray);if((d?.error||[]).length||!rows)throw new Error("Kraken returned no candle data.");return rows.map(r=>({timestamp:Number(r[0])*1000,open:r[1],high:r[2],low:r[3],close:r[4],volume:r[6]}));};
 }else{
  endpoint="https://api.exchange.coinbase.com/products/"+encoded+"/candles?granularity="+map.coinbase;
  normalize=rows=>{if(!Array.isArray(rows))throw new Error("Coinbase returned no candle data.");return rows.map(r=>({timestamp:Number(r[0])*1000,open:r[3],high:r[2],low:r[1],close:r[4],volume:r[5]}));};
 }
 try{
  const response=await fetch(endpoint,{headers:{"accept":"application/json","user-agent":"PASSPOINT-AI/1.0"},cf:{cacheTtl:5,cacheEverything:true}});
  if(!response.ok)return json({error:"Market-data provider returned HTTP "+response.status,provider,symbol},502);
  const raw=await response.json();
  const rows=normalize(raw);
  if(!Array.isArray(rows)||rows.length<100)return json({error:"Provider returned fewer than 100 candles; AI analysis requires a larger verified history."},502);
  rows.sort((a,b)=>a.timestamp-b.timestamp);
  const candles=rows.slice(-limit).map(row=>({timestamp:Number(row.timestamp),open:Number(row.open),high:Number(row.high),low:Number(row.low),close:Number(row.close),volume:Number(row.volume)}));
  if(candles.some(row=>!validCandle(row)))return json({error:"Provider returned malformed OHLCV data.",provider,symbol},502);
  for(let i=1;i<candles.length;i++)if(candles[i].timestamp<=candles[i-1].timestamp)return json({error:"Provider returned duplicate or unordered candle timestamps."},502);
  return json({provider:provider.toLowerCase(),product:"spot",symbol,interval, candles,source:"official public exchange REST API",received_at:new Date().toISOString(),live_execution_enabled:false});
 }catch(error){return json({error:error instanceof Error?error.message:"Market-data request failed.",provider:provider.toLowerCase(),symbol},502);}
}


async function aiAnalyze(request,env) {
 const user=await getUser(request,env);
 if(!user)return json({error:"Authentication required."},401);
 if(!env.AI_ENGINE_URL||!env.PASSPOINT_AI_SERVICE_KEY)return json({error:"AI inference service is not configured. Public market data remains available, but AI predictions are unavailable until the private AI service is deployed and secured."},503);
 const incoming=new URL(request.url);
 const provider=(incoming.searchParams.get("provider")||"").toUpperCase();
 const symbol=validMarketSymbol(incoming.searchParams.get("symbol"));
 const interval=incoming.searchParams.get("interval")||"1m";
 if(!symbol)return json({error:"A valid provider-native symbol is required."},400);
 const candleUrl=new URL(request.url);
 candleUrl.pathname="/api/market-data/candles";
 const marketResponse=await publicCandles(new Request(candleUrl.toString(),{method:"GET"}));
 const market=await marketResponse.json();
 if(!marketResponse.ok)return json({error:market.error||"Verified market data is unavailable."},marketResponse.status);
 const bars=market.candles.map(c=>({timestamp:Math.floor(c.timestamp/1000),open:c.open,high:c.high,low:c.low,close:c.close,volume:c.volume}));
 let endpoint;
 try{endpoint=new URL("/v1/analyze",env.AI_ENGINE_URL);}catch{return json({error:"AI service endpoint configuration is invalid."},503);}
 if(endpoint.protocol!=="https:")return json({error:"AI service must use HTTPS."},503);
 try{
  const response=await fetch(endpoint.toString(),{method:"POST",headers:{"content-type":"application/json","x-passpoint-ai-key":env.PASSPOINT_AI_SERVICE_KEY},body:JSON.stringify({symbol,timeframe:interval,bars})});
  const result=await response.json().catch(()=>({}));
  if(!response.ok)return json({error:result.detail||"AI inference service rejected this analysis request.",ai_status:response.status},response.status===409?409:502);
  return json({provider:provider.toLowerCase(),product:"spot",symbol,interval,market_data_source:market.source,market_data_received_at:market.received_at,analysis:result,order_submitted:false,live_execution_enabled:false});
 }catch{return json({error:"Private AI inference service could not be reached.",order_submitted:false},502);}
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
export default {async fetch(request,env){const url=new URL(request.url);if(request.method==="OPTIONS")return new Response(null,{status:204,headers:{"allow":"GET, POST, DELETE, OPTIONS","access-control-allow-methods":"GET, POST, DELETE, OPTIONS","access-control-allow-headers":"content-type"}});if(url.pathname==="/api/ai/analyze"&&request.method==="GET")return aiAnalyze(request,env);if(url.pathname==="/api/market-data/candles"&&request.method==="GET")return publicCandles(request);if(url.pathname==="/api/market-data/ticker"&&request.method==="GET")return publicTicker(request);if(url.pathname==="/api/health"&&request.method==="GET"){try{await env.DB.prepare("SELECT 1").first();return json({status:"ok",service:"PASSPOINT API",database:"connected",mode:"hybrid-integration-foundation",liveTradingEnabled:false})}catch{return json({status:"degraded",database:"unavailable"},503)}}
 if(request.method!=="GET"&&request.method!=="POST"&&request.method!=="DELETE")return json({error:"Method not allowed."},405);
 if(url.pathname==="/api/auth/register"&&request.method==="POST")return auth(request,env,true);
 if(url.pathname==="/api/auth/login"&&request.method==="POST")return auth(request,env,false);
 if(url.pathname==="/api/auth/logout"&&request.method==="POST"){const token=cookieValue(request);if(token)await env.DB.prepare("DELETE FROM auth_sessions WHERE token_hash=?").bind(await digest(token)).run();return json({message:"Signed out."},200,{"set-cookie":cookie("",0)})}
 if(url.pathname==="/api/me"&&request.method==="GET"){const user=await getUser(request,env);if(!user)return json({error:"Authentication required."},401);return json({user})}
 if(url.pathname==="/api/broker-connections"){const user=await getUser(request,env);if(!user)return json({error:"Authentication required."},401);return brokerConnections(request,env,user)}
 const match=url.pathname.match(/^\/api\/broker-connections\/([0-9a-f-]{36})$/i);
 if(match&&request.method==="DELETE"){const user=await getUser(request,env);if(!user)return json({error:"Authentication required."},401);const result=await env.DB.prepare("DELETE FROM broker_connections WHERE id=? AND user_id=?").bind(match[1],user.id).run();if(!result.meta?.changes)return json({error:"Connection not found."},404);return json({deleted:true,id:match[1]})}
 return json({error:"Not found."},404)}};
