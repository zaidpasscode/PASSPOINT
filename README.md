# PASSPOINT AI

PASSPOINT AI is an AI/ML trading automation software project. It is not a broker, exchange, custodian or customer-funds platform. Users connect their own accounts with supported brokers; the broker remains responsible for accounts, funds, order execution and settlement.

## Product scope

- AI/ML market analysis and automated decision support.
- Secure, user-authorized connections to supported third-party brokers.
- Risk controls and verified execution through the connected broker, only after each integration passes security and operational testing.
- No PASSPOINT wallet, customer deposits, withdrawals, pooled funds or internally fabricated trading accounts.
- No invented market prices, account balances, fills, profits or AI performance claims.

## AI engine foundation

See [AI engine setup](services/ai-engine/README.md). The first milestone includes OHLCV validation, technical feature engineering, a gradient-boosting/random-forest ensemble baseline, chronological holdout evaluation, authenticated train/analyze APIs and a fail-closed risk-policy gate.

This is an initial baseline, not a claim of state-of-the-art performance or profitability. The engine does not fetch market data or submit broker orders. Live use requires verified broker data adapters, deeper walk-forward testing, realistic transaction-cost simulation, model approval, monitoring and separately tested execution adapters.

## Infrastructure

- GitHub for source control and CI.
- Cloudflare Worker public market-data proxy for validated, read-only Spot tickers and normalized OHLCV candles from Binance, Bybit, OKX, Kraken and Coinbase Exchange.
- Cloudflare Workers and D1 for existing account/API foundation.
- Cloudflare Pages for frontend hosting.
- Private, isolated services for broker connectivity and Python ML workloads.
- Python 3.12 for the AI service.

Never expose internal AI or broker services directly to the public internet. Keep service credentials out of browser code and source control.

## Existing project state

The current Cloudflare API and authentication foundation exists. Earlier MT5 bridge code is an isolated integration prototype and is not a production multi-user execution system. The AI-only product direction supersedes the previous broker-workspace/dashboard scope. Do not deploy the AI service or enable real-money automation until the staged validation and security gates are complete.
