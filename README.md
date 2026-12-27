# PASSPOINT

PASSPOINT is a demo-only digital-options interface. It uses generated illustrative prices and simulated trades; it does not connect to a broker or accept deposits.

## Build
```sh
npm run build
```
The build uses Node.js only and copies the static site from `public/` to `dist/`.

## Cloudflare
- Pages project: `passpoint-web`
- Build command: `npm run build`
- Build output: `dist`
- Root directory: `/`
- Pages Function `functions/api/[...path].js` proxies same-origin API requests to the `PASSPOINT_API` service binding.
- Worker `passpoint-api` uses D1 binding `DB`.

Never use demo balances or simulated results as real-money trading information.
