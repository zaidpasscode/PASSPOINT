import test from "node:test";
import assert from "node:assert/strict";
import worker from "./worker.js";

function env() {
  const tenants = new Map(), projects = [];
  const DB = {
    async prepare(sql) {
      return {
        bind(...args) {
          return {
            async first() {
              if (sql.includes("SELECT 1")) return { ok: 1 };
              if (sql.includes("FROM cloud_tenants")) return tenants.get(args[0]) || null;
              return null;
            },
            async all() {
              if (sql.includes("FROM cloud_projects")) return { results: projects.filter(p => p.tenant_id === args[0]) };
              return { results: [] };
            },
            async run() {
              if (sql.includes("INSERT INTO cloud_tenants")) {
                if ([...tenants.values()].some(t => t.slug === args[2])) throw new Error("duplicate");
                tenants.set(args[0], { id: args[0], name: args[1], slug: args[2], status: "active" });
              }
              if (sql.includes("INSERT INTO cloud_projects")) {
                if (projects.some(p => p.tenant_id === args[1] && p.slug === args[3])) throw new Error("duplicate");
                projects.push({ id: args[0], tenant_id: args[1], name: args[2], slug: args[3], runtime: args[4], status: "created" });
              }
              return { success: true };
            }
          };
        }
      };
    }
  };
  return { DB, CLOUD_ADMIN_KEY: "x".repeat(40), __tenants: tenants, __projects: projects };
}
const req = (path, method = "GET", body, key) => new Request("https://cloud.test" + path, {
  method, headers: { ...(body ? { "content-type": "application/json" } : {}), ...(key ? { "x-cloud-admin-key": key } : {}) },
  ...(body ? { body: JSON.stringify(body) } : {})
});

test("health reports database and honestly reports no compute", async () => {
  const response = await worker.fetch(req("/v1/health"), env());
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.compute, "not-provisioned");
  assert.equal(body.customerWorkloadsEnabled, false);
});

test("catalog never advertises unbuilt compute as available", async () => {
  const response = await worker.fetch(req("/v1/catalog"), env());
  const body = await response.json();
  assert.equal(body.stage, "control-plane-prototype");
  assert.equal(body.capabilities.find(x => x.id === "virtual-machines").status, "not-implemented");
});

test("admin routes reject missing credentials", async () => {
  const response = await worker.fetch(req("/v1/admin/tenants", "POST", { name: "Test Org", slug: "test-org" }), env());
  assert.equal(response.status, 401);
});

test("admin can create tenant and project metadata", async () => {
  const e = env(), key = e.CLOUD_ADMIN_KEY;
  const tenantResponse = await worker.fetch(req("/v1/admin/tenants", "POST", { name: "Test Org", slug: "test-org" }, key), e);
  assert.equal(tenantResponse.status, 201);
  const tenant = (await tenantResponse.json()).tenant;
  const projectResponse = await worker.fetch(req("/v1/admin/projects", "POST", { tenant_id: tenant.id, name: "Website", slug: "website", runtime: "static" }, key), e);
  assert.equal(projectResponse.status, 201);
  assert.equal((await projectResponse.json()).project.status, "created");
});

test("invalid project runtime is rejected", async () => {
  const e = env(), key = e.CLOUD_ADMIN_KEY;
  const tenantResponse = await worker.fetch(req("/v1/admin/tenants", "POST", { name: "Test Org", slug: "test-org" }, key), e);
  const tenant = (await tenantResponse.json()).tenant;
  const response = await worker.fetch(req("/v1/admin/projects", "POST", { tenant_id: tenant.id, name: "Bad", slug: "bad", runtime: "root-shell" }, key), e);
  assert.equal(response.status, 400);
});
