# PASSPOINT

PASSPOINT is being developed as a user-owned, multi-broker trading workspace. A PASSPOINT login is a normal platform account; it is not a simulated broker account.

## Product direction

- **LIVE:** connect a user's own real broker account. Real account balances, quotes, orders, profit and loss must be broker-confirmed.
- **BROKER DEMO:** optionally connect the user's own broker-provided demo account. Its prices and simulated funds come from that broker.
- The platform must never invent prices, balances or fills and present them as live broker information.
- The current MT5 connector is an integration foundation. Neither live nor broker-demo order execution is enabled through the website yet.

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

Apply migrations in order to the target D1 database before deploying Worker changes:
- `migrations/0001_initial_schema.sql`
- `migrations/0002_authentication.sql`
- `migrations/0003_mt5_demo_foundation.sql`

The account registration flow creates a PASSPOINT user profile, password credential and session atomically. It does not create a simulated wallet or demo trading balance.

## MT5 bridge

See [MT5 bridge setup](services/mt5-bridge/README.md) and [hybrid architecture](docs/architecture/mt5-demo-hybrid.md).

The Python bridge requires a Windows machine/VPS with the MetaTrader 5 desktop terminal. It must run in an isolated environment per connected account and be reachable only over a private authenticated network.

## Current limitations

- The web UI can save a broker profile, but this is not broker authentication.
- The MT5 bridge is not yet connected to the Cloudflare Worker or frontend.
- Live market data must come from a verified broker/data-provider connection; until then the UI intentionally shows a waiting state instead of fabricated quotes.
- No real-money trading, customer deposits, withdrawals, custody or profit guarantees are enabled.
- Do not expose the bridge publicly or enable execution until account isolation, private networking, persistent idempotency/rate limits, authorization, risk controls and end-to-end tests are complete.
