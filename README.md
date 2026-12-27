# PASSPOINT

PASSPOINT is an independent digital-options platform prototype. This repository is separate from the existing AI Forex project.

## Current deployment foundation

- Cloudflare Pages project: `passpoint-web` (GitHub-connected, production branch `main`)
- Pages project URL reserved: https://passpoint-web.pages.dev (first build is pending GitHub App authorization; do not treat as live yet)
- Cloudflare Worker API: `passpoint-api`
- Worker URL: https://passpoint-api.musazaid334.workers.dev
- D1 database: `passpoint-db`
- Same-origin Pages Function proxy: `/api/*` -> Worker service binding
- D1 tables: user profiles, password credentials, sessions, demo wallets, demo trades, bot settings, and audit events

## Authentication foundation

The Worker currently provides:
- `GET /api/health` — API and database health
- `POST /api/auth/register` — create an account and initial NGN demo wallet
- `POST /api/auth/login` — sign in
- `POST /api/auth/logout` — revoke the current session
- `GET /api/me` — return the authenticated profile and demo wallet

Passwords are hashed with PBKDF2-SHA-256. Session tokens are random, stored as SHA-256 hashes, and sent to browsers in Secure, HttpOnly, SameSite=Lax cookies. The frontend uses a same-origin Pages Function proxy; browser requests do not need cross-origin API access.

## Current trading stage

The trading dashboard is still a demo-only prototype:
- Chart values are generated, not live market prices.
- Demo orders are currently held in frontend state; persistent trade execution and settlement are not yet connected.
- The auto demo test is a randomized simulation, not an AI model.
- No broker, deposits, withdrawals, or real-money orders are connected.

## Next engineering milestones

1. Complete account security hardening (rate limits, password reset, email verification, session cleanup, and abuse protection).
2. Persist demo orders and wallet ledger changes server-side with transactional balance checks.
3. Connect a verified market-data feed with freshness and outage handling.
4. Build and evaluate the AI decision engine with backtesting and out-of-sample validation.
5. Add demo bot orchestration, stake limits, daily loss limits, and an emergency stop.
6. Integrate a broker only if it provides an official, authorized API and the required legal/compliance checks are complete.
7. Add monitoring, automated tests, backups, and operational alerts.

## Development

```bash
npm install
npm run dev
npm run build
```

Cloudflare configuration is in `wrangler.toml`. D1 schema migrations are in `migrations/`.

## Risk notice

Digital options are high risk. No AI system can guarantee profits. PASSPOINT must remain demo-only until the broker integration, security review, risk controls, and legal/compliance requirements have been independently verified.

## Build verification

GitHub Actions installs dependencies with `npm install` and runs the production build. The workflow intentionally does not use npm dependency caching until a lockfile is committed.
