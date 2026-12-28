# PASSPOINT CLOUD

PASSPOINT CLOUD is a mobile-first, independently developed cloud control plane. The long-term product goal is a public cloud platform; this repository currently contains the first control-plane prototype, not a general-purpose compute cloud.

## Architecture

```text
Mobile browser
    |
    v
Cloud dashboard (static web app)
    |
    v
Cloud control-plane API (Cloudflare Worker)
    |
    +---- D1: tenants, projects, audit events, resource metadata
    |
    +---- Provider adapters (future)
             |
             +---- Compute nodes / container runtimes (not yet provisioned)
             +---- Object storage (future)
             +---- Network / domains / certificates (future)
```

## MVP boundaries

Implemented in this foundation:
- Public service health and product catalog endpoints.
- Tenant and project metadata schema.
- Admin-only tenant/project provisioning endpoints.
- Input validation, bounded payloads, parameterized SQL, audit events, and fail-closed authorization.
- A responsive dashboard that clearly distinguishes control-plane readiness from actual compute capacity.

Not implemented yet:
- Virtual machines, bare-metal servers, Kubernetes, container scheduling, customer workloads, public IP allocation, snapshots, managed databases, billing, metering, or SLA.
- A customer self-service sign-up or customer API-key issuance system.
- Production multi-region or high-availability architecture.

The platform must never display invented compute capacity or claim that a project deployment is running when no compute adapter has actually started it.

## Free-first infrastructure

The initial control plane is designed for Cloudflare Workers, D1 and Pages free-tier limits where available. Free plans and quotas can change. No paid subscription, paid resource, or billing upgrade should be activated without explicit owner approval.

A free edge Worker and D1 database are not equivalent to a VM host. Actual customer code execution requires a separately provisioned compute substrate and isolation/security controls. We will add that only after evaluating a real provider or acquiring hardware.

## API contract

- `GET /v1/health` — API and database health.
- `GET /v1/catalog` — product capabilities and implementation status.
- `POST /v1/admin/tenants` — create a tenant; requires `X-Cloud-Admin-Key`.
- `GET /v1/admin/projects?tenant_id=...` — list tenant projects; admin only.
- `POST /v1/admin/projects` — create project metadata; admin only.

Admin key is a Worker secret named `CLOUD_ADMIN_KEY`; never commit it or send it in chat. Dashboard must not embed it.

## Local checks

Run the Worker tests with Node's built-in test runner:
```sh
node --test cloud-platform/api/worker.test.mjs
```

## Security gates before customer launch

1. Replace the single bootstrap admin secret with identity-based admin auth, MFA, scoped roles and key rotation.
2. Implement customer identity, tenant isolation tests and per-tenant authorization.
3. Add abuse protection, rate limits, quotas, billing/metering only after provider costs are known.
4. Build provider adapters and isolated compute execution with network egress controls.
5. Add immutable audit trails, backups, restore tests, monitoring and incident response.
6. Perform independent security review before accepting customer workloads.
