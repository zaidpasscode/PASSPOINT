const SESSION_COOKIE = "__Host-passpoint_session";
const SESSION_DAYS = 7;
const PBKDF2_ITERATIONS = 310000;

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers },
  });
}
function randomToken(bytes = 32) {
  const value = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...value)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}
function hex(bytes) {
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function digest(value) {
  return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
}
async function passwordHash(password, salt, iterations = PBKDF2_ITERATIONS) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(salt), iterations }, key, 256);
  return hex(bits);
}
function cookieValue(request, name) {
  const header = request.headers.get("cookie") || "";
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return rest.join("=");
  }
  return null;
}
function secureCookie(token, maxAge = SESSION_DAYS * 86400) {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}
function clearCookie() {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}
async function bodyJson(request) {
  const type = request.headers.get("content-type") || "";
  if (!type.includes("application/json")) return null;
  try { return await request.json(); } catch { return null; }
}
function validEmail(value) {
  return typeof value === "string" && value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}
function validPassword(value) {
  return typeof value === "string" && value.length >= 10 && value.length <= 128;
}
async function createSession(db, userId) {
  const token = randomToken();
  const tokenHash = await digest(token);
  const id = crypto.randomUUID();
  const expires = new Date(Date.now() + SESSION_DAYS * 86400000).toISOString();
  await db.prepare("INSERT INTO auth_sessions (id,user_id,token_hash,expires_at) VALUES (?,?,?,?)")
    .bind(id, userId, tokenHash, expires).run();
  return token;
}
async function currentUser(request, env) {
  const token = cookieValue(request, SESSION_COOKIE);
  if (!token) return null;
  const tokenHash = await digest(token);
  const row = await env.DB.prepare(
    "SELECT p.id,p.email,p.display_name,s.id AS session_id FROM auth_sessions s JOIN user_profiles p ON p.id=s.user_id WHERE s.token_hash=? AND s.expires_at > ? LIMIT 1"
  ).bind(tokenHash, new Date().toISOString()).first();
  if (!row) return null;
  await env.DB.prepare("UPDATE auth_sessions SET last_seen_at=? WHERE id=?")
    .bind(new Date().toISOString(), row.session_id).run();
  return { id: row.id, email: row.email, displayName: row.display_name || "" };
}
async function handleAuth(request, env, action) {
  const body = await bodyJson(request);
  if (!body) return json({ error: "Send a valid JSON request." }, 400);
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = body.password;
  if (!validEmail(email) || !validPassword(password)) {
    return json({ error: "Enter a valid email and a password of 10–128 characters." }, 400);
  }

  if (action === "register") {
    const displayName = typeof body.displayName === "string" ? body.displayName.trim().slice(0, 80) : "";
    const existing = await env.DB.prepare("SELECT id FROM user_profiles WHERE email=?").bind(email).first();
    if (existing) return json({ error: "An account with this email already exists." }, 409);
    const userId = crypto.randomUUID();
    const salt = randomToken(16);
    const hash = await passwordHash(password, salt);
    try {
      await env.DB.batch([
        env.DB.prepare("INSERT INTO user_profiles (id,email,display_name) VALUES (?,?,?)").bind(userId,email,displayName),
        env.DB.prepare("INSERT INTO user_credentials (user_id,password_hash,password_salt,password_iterations) VALUES (?,?,?,?)").bind(userId,hash,salt,PBKDF2_ITERATIONS),
        env.DB.prepare("INSERT INTO demo_wallets (id,user_id,currency,balance_minor_units) VALUES (?,?,?,?)").bind(crypto.randomUUID(),userId,"NGN",1000000),
        env.DB.prepare("INSERT INTO bot_settings (user_id) VALUES (?)").bind(userId),
      ]);
    } catch {
      return json({ error: "Account creation failed. Please try again." }, 500);
    }
    const token = await createSession(env.DB, userId);
    return json({ user: { id:userId,email,displayName }, message:"Account created. Your demo wallet is ready." }, 201, { "set-cookie": secureCookie(token) });
  }

  const row = await env.DB.prepare(
    "SELECT p.id,p.email,p.display_name,c.password_hash,c.password_salt,c.password_iterations FROM user_profiles p JOIN user_credentials c ON c.user_id=p.id WHERE p.email=? LIMIT 1"
  ).bind(email).first();
  if (!row) return json({ error: "Invalid email or password." }, 401);
  const candidate = await passwordHash(password, row.password_salt, row.password_iterations);
  if (candidate !== row.password_hash) return json({ error: "Invalid email or password." }, 401);
  const token = await createSession(env.DB, row.id);
  return json({ user: { id:row.id,email:row.email,displayName:row.display_name || "" } }, 200, { "set-cookie": secureCookie(token) });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: { "allow": "GET, POST, OPTIONS", "access-control-allow-methods": "GET, POST, OPTIONS", "access-control-allow-headers": "content-type" } });
    }
    if (request.method !== "GET" && request.method !== "POST") return json({ error:"Method not allowed." },405,{allow:"GET, POST"});
    if (request.method === "POST") {
      const origin = request.headers.get("origin");
      if (origin && origin !== url.origin) return json({ error:"Cross-origin request blocked." },403);
    }

    if (url.pathname === "/api/health" && request.method === "GET") {
      try {
        await env.DB.prepare("SELECT 1 AS ok").first();
        return json({ status:"ok", service:"PASSPOINT API", database:"connected", mode:"demo-only" });
      } catch {
        return json({ status:"degraded", service:"PASSPOINT API", database:"unavailable" },503);
      }
    }
    if (url.pathname === "/api/auth/register" && request.method === "POST") return handleAuth(request,env,"register");
    if (url.pathname === "/api/auth/login" && request.method === "POST") return handleAuth(request,env,"login");
    if (url.pathname === "/api/auth/logout" && request.method === "POST") {
      const token = cookieValue(request,SESSION_COOKIE);
      if (token) await env.DB.prepare("DELETE FROM auth_sessions WHERE token_hash=?").bind(await digest(token)).run();
      return json({ message:"Signed out." },200,{ "set-cookie":clearCookie() });
    }
    if (url.pathname === "/api/me" && request.method === "GET") {
      const user = await currentUser(request,env);
      if (!user) return json({ error:"Authentication required." },401);
      const wallet = await env.DB.prepare("SELECT currency,balance_minor_units FROM demo_wallets WHERE user_id=?").bind(user.id).first();
      return json({ user, demoWallet: wallet ? { currency:wallet.currency, balanceMinorUnits:wallet.balance_minor_units } : null });
    }
    return json({ error:"Not found." },404);
  },
};
