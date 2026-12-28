# PASSPOINT MT5 Demo Hybrid Architecture

## Selected operating model

- User-owned broker account (bring your own account).
- MT5 demo environment only for the first release.
- Hybrid deployment: Cloudflare for web/API/auth/orchestration; dedicated Windows host for the MT5 terminal and Python bridge.
- No custody of customer funds and no broker passwords stored by PASSPOINT.

## Request flow

1. User authenticates with PASSPOINT.
2. User registers an MT5 connection by its account label, broker server and demo account identifier. The terminal is logged in locally by the account owner.
3. Cloudflare API checks the user's session and ownership of the connection.
4. Cloudflare sends an authenticated server-to-server request to the private bridge.
5. The bridge independently verifies that the terminal account is DEMO.
6. The risk service validates the request before the bridge submits it.
7. Broker response and subsequent position state are recorded with an audit trail.

## Security requirements before multi-user use

- Do not put broker passwords, MT5 terminal credentials or service keys in browser storage, D1 or logs.
- Isolate terminal sessions per user/account. A single shared MT5 terminal must never be used to trade different customers' accounts.
- Use a private authenticated network path between Cloudflare and the bridge.
- Add replay protection/idempotency and persistent rate limiting before enabling order submission.
- Validate symbol contract size, min/max volume, volume step, stops level, filling mode, margin and trading session for every broker.
- Enforce per-user limits server-side and require explicit opt-in for each demo account.
- Keep demo and live environments separate by configuration, credentials, infrastructure and database permissions. No live endpoint exists in this milestone.

## Phases

1. MT5 demo bridge foundation and database metadata migration.
2. Authenticated Cloudflare-to-bridge proxy and per-user broker connection management.
3. Demo account connection verification, market data and position synchronization.
4. Order idempotency, risk controls and demo order workflow.
5. Historical data ingestion, model training, backtesting and paper-trading evaluation.
6. Additional broker adapters using a common connector contract.

## Important operational limitation

The Python MetaTrader5 package communicates with a locally installed MT5 terminal. It is not a portable Cloudflare Worker dependency. Run the bridge on Windows with MT5 installed. For multiple users, provision isolated terminal processes or isolated Windows hosts; never share one terminal session across accounts.
