const JSON_HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" };
const RUNTIMES = new Set(["static", "worker", "container", "vm"]);
const json = (data, status = 200, extra = {}) => new Response(JSON.stringify(data), { status, headers: { ...JSON_HEADERS, ...extra } });
const id = () => crypto.randomUUID();
const clean = (v, max = 120) => typeof v === "string" ? v.trim().slice(0, max) : "";
const slugOk = v => /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/.test(v);
async function readBody(request) {
  const length = Number(request.headers.get("content-length") || 0);
  if (length > 8192) return null;
  try { const value = await request.json(); return value && typeof value === "object" && !Array.isArray(value) ? value : null; }
  catch { return null; }
}
function allowedOrigin(request, env) {
  const origin = request.headers.get("origin");
  if (!origin) return {};
  if (env.CLOUD_DASHBOARD_ORIGIN && origin === env.CLOUD_DASHBOARD_ORIGIN) return { "access-control-allow-origin": origin, "vary": "Origin" };
  return {};
}
function isAdmin(request, env) {
  const expected = env.CLOUD_ADMIN_KEY;
  const supplied = request.headers.get("x-cloud-admin-key") || "";
  return typeof expected === "string" && expected.length >= 32 && supplied.length === expected.length && supplied === expected;
}
async function audit(db, actor, action, type, resourceId, outcome, details = {}) {
  await db.prepare("INSERT INTO cloud_audit_events(id,actor,action,resource_type,resource_id,outcome,details_json) VALUES(?,?,?,?,?,?,?)")
    .bind(id(), actor, action, type, resourceId || null, outcome, JSON.stringify(details)).run();
}
const catalog = {
  name: "PASSPOINT CLOUD",
  release: "0.1.0-foundation",
  stage: "control-plane-prototype",
  capabilities: [
    { id: "control-api", name: "Cloud control API", status: "implemented" },
    { id: "tenant-metadata", name: "Tenant metadata", status: "schema-ready" },
    { id: "project-metadata", name: "Project registry", status: "implemented" },
    { id: "audit-log", name: "Administrative audit log", status: "implemented" },
    { id: "static-hosting", name: "Static application hosting", status: "provider-integration-required" },
    { id: "containers", name: "Container compute", status: "not-implemented" },
    { id: "virtual-machines", name: "Virtual machines", status: "not-implemented" },
    { id: "object-storage", name: "Object storage service", status: "not-implemented" },
    { id: "managed-databases", name: "Managed databases", status: "not-implemented" },
    { id: "networking", name: "Virtual networking and public IPs", status: "not-implemented" }
  ],
  billing: { mode: "disabled", paidResourcesMayBeCreated: false },
  customerWorkloadsEnabled: false
};
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const cors = allowedOrigin(request, env);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...cors, "access-control-allow-methods": "GET,POST,OPTIONS", "access-control-allow-headers": "content-type,x-cloud-admin-key", "access-control-max-age": "86400" } });
    if (url.pathname === "/v1/health" && request.method === "GET") {
      try {
        await env.DB.prepare("SELECT 1 AS ok").first();
        return json({ status: "ok", service: "PASSPOINT CLOUD control plane", database: "connected", compute: "not-provisioned", customerWorkloadsEnabled: false }, 200, cors);
      } catch {
        return json({ status: "degraded", service: "PASSPOINT CLOUD control plane", database: "unavailable" }, 503, cors);
      }
    }
    if (url.pathname === "/v1/catalog" && request.method === "GET") return json(catalog, 200, cors);

    if (url.pathname.startsWith("/v1/admin/")) {
      if (!isAdmin(request, env)) {
        await audit(env.DB, "unknown", "admin_access", "api", url.pathname, "denied").catch(() => {});
        return json({ error: "Administrator authentication required." }, 401, cors);
      }
      if (url.pathname === "/v1/admin/tenants" && request.method === "POST") {
        const body = await readBody(request);
        if (!body) return json({ error: "Send a JSON object smaller than 8 KB." }, 400, cors);
        const name = clean(body.name), slug = clean(body.slug, 64).toLowerCase();
        if (name.length < 2 || !slugOk(slug)) return json({ error: "Provide a tenant name and a valid lowercase slug." }, 400, cors);
        const tenantId = id();
        try {
          await env.DB.prepare("INSERT INTO cloud_tenants(id,name,slug,status) VALUES(?,?,?,'active')").bind(tenantId, name, slug).run();
          await audit(env.DB, "admin", "tenant.create", "tenant", tenantId, "success", { slug });
          return json({ tenant: { id: tenantId, name, slug, status: "active" } }, 201, cors);
        } catch {
          await audit(env.DB, "admin", "tenant.create", "tenant", tenantId, "failure", { slug }).catch(() => {});
          return json({ error: "Tenant could not be created. The slug may already exist." }, 409, cors);
        }
      }
      if (url.pathname === "/v1/admin/projects" && request.method === "GET") {
        const tenantId = clean(url.searchParams.get("tenant_id"), 64);
        if (!tenantId) return json({ error: "tenant_id is required." }, 400, cors);
        const rows = await env.DB.prepare("SELECT id,tenant_id,name,slug,runtime,status,created_at FROM cloud_projects WHERE tenant_id=? ORDER BY created_at DESC LIMIT 100").bind(tenantId).all();
        return json({ projects: rows.results || [] }, 200, cors);
      }
      if (url.pathname === "/v1/admin/projects" && request.method === "POST") {
        const body = await readBody(request);
        if (!body) return json({ error: "Send a JSON object smaller than 8 KB." }, 400, cors);
        const tenantId = clean(body.tenant_id, 64), name = clean(body.name), slug = clean(body.slug, 64).toLowerCase();
        const runtime = clean(body.runtime || "static", 20);
        if (!tenantId || name.length < 2 || !slugOk(slug) || !RUNTIMES.has(runtime)) return json({ error: "Provide tenant_id, project name, valid slug and supported runtime." }, 400, cors);
        const tenant = await env.DB.prepare("SELECT id FROM cloud_tenants WHERE id=? AND status='active'").bind(tenantId).first();
        if (!tenant) return json({ error: "Active tenant not found." }, 404, cors);
        const projectId = id();
        try {
          await env.DB.prepare("INSERT INTO cloud_projects(id,tenant_id,name,slug,runtime,status) VALUES(?,?,?,?,?,'created')").bind(projectId, tenantId, name, slug, runtime).run();
          await audit(env.DB, "admin", "project.create", "project", projectId, "success", { tenantId, runtime });
          return json({ project: { id: projectId, tenant_id: tenantId, name, slug, runtime, status: "created" }, note: "Metadata created only. No compute resource or customer workload has been provisioned." }, 201, cors);
        } catch {
          await audit(env.DB, "admin", "project.create", "project", projectId, "failure", { tenantId, runtime }).catch(() => {});
          return json({ error: "Project could not be created. The slug may already exist for this tenant." }, 409, cors);
        }
      }
      return json({ error: "Admin route not found." }, 404, cors);
    }
    return json({ error: "Not found." }, 404, cors);
  }
};
