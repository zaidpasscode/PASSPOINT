# PASSPOINT connector service

This package is the provider-neutral connector foundation. It currently implements **read-only public Spot ticker retrieval** for Binance, Bybit, OKX, Kraken and Coinbase Exchange.

## Implemented today

| Provider | Implemented product | Required native symbol example |
|---|---|---|
| Binance | Spot public ticker | `BTCUSDT` |
| Bybit | Spot public ticker | `BTCUSDT` |
| OKX | Spot public ticker | `BTC-USDT` |
| Kraken | Spot public ticker | `XBTUSD` (use the exact pair identifier returned by Kraken) |
| Coinbase Exchange | Spot public ticker | `BTC-USD` |

Symbols are deliberately passed in provider-native format. PASSPOINT does not guess that an exchange's pair naming convention matches another exchange's. A production instrument directory must be added before cross-provider symbol discovery or order sizing.

## Current guarantees and limits

- Public ticker requests do not require customer API keys and do not expose customer accounts.
- HTTP/network failures, malformed JSON, malformed provider payloads and non-positive/non-finite prices fail closed.
- The connector has an 8-second request timeout. It does not retry blindly; provider-specific rate limits and retry policies must be added before sustained production polling.
- The implemented adapters are Spot ticker only. Listing derivatives or options in a provider's asset classes does not mean those products are connected.
- Provider metadata separates catalogued integrations, implemented public market data, private account access and order execution.
- Private account methods and order placement intentionally fail closed. No live order can be submitted through this package.
- Forex providers (cTrader, MT5, OANDA, IG, Interactive Brokers, Saxo, FXCM and FOREX.com) are catalogued, not connected.
- No exchange/broker API secret belongs in source code, browser storage, logs or chat. The future authorization layer must use encrypted per-user secrets, least-privilege permissions and explicit user consent.

## Run tests

```sh
python -m unittest discover -s services/connectors/tests -v
```

## Production gates still required

1. Instrument metadata and symbol/precision/minimum-notional normalization per provider.
2. Secure per-user OAuth/API-key authorization, encrypted secret storage, revocation and permission checks.
3. Private account, balances, positions and order-history adapters.
4. Market-data freshness checks, WebSocket lifecycle management, rate-limit budgets and provider-specific retry/backoff.
5. Risk engine with per-user limits, max exposure, loss limits, price collars and kill switch.
6. Idempotent order submission, timeout-safe reconciliation, audit trail and duplicate-order prevention.
7. Provider sandbox/contract tests and a controlled rollout before any live order capability.
8. Frontend/API integration, operational monitoring, alerting, incident response and security review.

A passing unit test suite validates code paths with mocked provider responses; it does not prove that a real account is authorized, that a public endpoint is reachable from production, or that live trading works.
