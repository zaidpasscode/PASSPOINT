# PASSPOINT AI-only architecture

## Product boundary

PASSPOINT is an AI/ML software tool. It is not a broker, exchange, custodian, wallet or deposit/withdrawal service. Users retain their own broker relationship and funds. PASSPOINT's software receives authorized market/account data and, only after explicit authorization and validation, sends trade instructions to the user's broker.

## Core components

1. **Identity and tenant boundary** — PASSPOINT user identity, sessions and per-user authorization.
2. **Broker adapters** — provider-specific adapters behind a common contract. Each adapter declares supported data, account modes, order types, idempotency and execution semantics. Unsupported APIs are not emulated or scraped.
3. **Market-data ingestion** — timestamped OHLCV/tick data with source, symbol mapping, timezone, sequence/gap checks and stale-feed detection.
4. **Feature pipeline** — deterministic, versioned transformations shared by training and inference.
5. **ML inference** — versioned model artifact, schema validation, calibrated class probabilities where justified, model/data lineage and drift monitoring.
6. **Decision policy** — converts model output into a candidate decision only when market quality, model approval and strategy constraints pass.
7. **Risk gateway** — independent fail-closed limits. It may reject any candidate irrespective of model confidence.
8. **Execution adapter** — broker-specific request mapping, idempotency key, preflight check, broker acknowledgement, reconciliation and audit record.
9. **Observability** — structured logs, metrics, traces, model version, data timestamps, decision reason and broker response without secrets.

## Model foundation currently in repository

The first baseline uses engineered OHLCV features and a soft-voting ensemble (histogram gradient boosting + random forest). It supports chronological holdout evaluation and a configurable forward-return label horizon. This is a research baseline only. It does not fetch data or execute orders.

## Required validation before live execution

- Verify market-data provenance, symbol mapping, timestamp order, gaps, stale quotes and duplicate bars.
- Evaluate multiple chronological walk-forward folds with a purge/embargo around label horizons.
- Model transaction costs: spread, commission, swap/financing where relevant, slippage, latency and rejected orders.
- Report expectancy, profit factor, drawdown, exposure, turnover, calibration, class metrics and confidence intervals; do not optimize accuracy alone.
- Test across instruments, timeframes and distinct market regimes; retain a truly untouched final test set.
- Validate broker minimum size, step size, contract size, margin, stops, trading hours, order type and filling policy.
- Use genuine broker demo accounts for integration validation.
- Enforce per-user isolated execution sessions; never share one terminal session across users.
- Require explicit user authorization, per-user risk limits, persistent idempotency, reconciliation, audit trail and emergency stop.
- Roll out with monitoring and a kill switch. A model is never automatically promoted to live solely because one metric is high.

## Failure policy

Fail closed on missing/stale data, unknown broker state, model mismatch, unapproved model, risk-service error, authentication failure, duplicate/ambiguous order, rate limit, clock drift or broker disconnect. Never retry a non-idempotent order blindly; reconcile broker state first.

## Phased delivery

1. AI research and inference foundation (current milestone).
2. Data adapters and data-quality monitoring.
3. Robust walk-forward evaluation and model registry.
4. Broker read-only connectivity and per-user isolation.
5. Genuine broker-demo execution with persistent idempotency and reconciliation.
6. Limited live execution only after separate security, user-consent, risk and regulatory reviews.
