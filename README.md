# PASSPOINT

PASSPOINT is being developed as a user-owned, multi-broker trading workspace. The existing web interface remains a **demo-only digital-options simulator**. The first broker integration foundation is MetaTrader 5 (MT5), using demo accounts only.

No live-money trading, customer deposits, withdrawals, custody or profit guarantees are enabled.

## Build the web application

```sh
npm run build
```

The build uses Node.js and copies the static site from `public/` to `dist/`.

## Cloudflare deployment

- Pages project: `passpoint-web`
- Build command: `npm run build`
- Build output: `dist`
- Root directory: `/`
- Pages Function `functions/api/[...path].js` proxies same-origin API requests to the `PASSPOINT_API` service binding.
- Worker `passpoint-api` uses D1 binding `DB`.

## MT5 demo bridge (new foundation)

See [MT5 Demo Bridge setup](services/mt5-bridge/README.md) and [hybrid architecture](docs/architecture/mt5-demo-hybrid.md).

The Python bridge runs on a Windows machine/VPS with the MetaTrader 5 desktop terminal installed and logged into a DEMO account. It exposes authenticated account, symbol, quote, position and demo-order endpoints. It refuses to operate if the terminal reports a non-demo account.

Apply the new D1 schema migration `migrations/0003_mt5_demo_foundation.sql` before adding the Cloudflare broker-management API.

### Important deployment boundary

The MT5 bridge is not yet connected to the Cloudflare Worker or the frontend. Do not expose it publicly or configure production routing until a private authenticated tunnel, per-user terminal isolation, request idempotency, persistent rate limits and end-to-end authorization have been implemented and tested.

The current MT5 bridge is a single-terminal demo integration foundation, not a multi-user production execution service. A dedicated terminal process or isolated host is required for each connected account.

Never use illustrative demo balances, simulated results or demo executions as real-money trading information.
