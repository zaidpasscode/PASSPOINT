# PASSPOINT connector service

This package is the provider-neutral connector foundation. It currently implements **read-only public ticker retrieval** for Binance Spot, Bybit Spot, OKX Spot, Kraken Spot and Coinbase Exchange. It also exposes a truthful directory of crypto and FX providers.

## Current guarantees and limits

- Public tickers do not require exchange API keys and do not expose customer accounts.
- Provider metadata distinguishes public market data from private account authorization and order execution.
- Private account methods and order placement intentionally fail closed. No live order can be submitted through this package.
- Forex providers are catalogued, not connected. cTrader, MT5, OANDA, IG, Interactive Brokers, Saxo, FXCM and FOREX.com need provider-specific authentication and account eligibility work.
- No exchange/broker API secret belongs in source code, browser storage, logs or chat. The future authorization layer must use encrypted per-user secrets, least-privilege keys and explicit user consent.

## Run tests

```sh
python -m unittest discover -s services/connectors/tests -v
```

## Next engineering gates

1. Add provider-specific auth/OAuth and encrypted credential vault.
2. Add account/position/order read adapters and provider sandbox contract tests.
3. Add symbol, precision, lot-size, minimum-notional and product metadata normalization.
4. Add a risk engine, idempotent order submission, execution reconciliation and emergency stop.
5. Enable live trading only after provider-specific integration tests and explicit user authorization.
