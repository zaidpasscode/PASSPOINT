# PASSPOINT AI Engine

This is the first AI/ML foundation for PASSPOINT. It is an analysis and model-training service, not a broker, wallet, exchange or order-execution service.

## Capabilities in this milestone

- Strict timestamp and OHLCV validation, including chronological order and candle consistency.
- Feature engineering: returns, EMA relationships, RSI, MACD, ATR, Bollinger position/width, volume z-score, candle range/body and trend strength.
- Soft-voting ensemble using histogram gradient boosting and random forest.
- Future-horizon directional labels with a configurable minimum-return threshold.
- Chronological 80/20 holdout evaluation (never random train/test shuffling).
- Model persistence with atomic file replacement and separate artifacts per instrument/timeframe, preventing accidental cross-market model reuse.
- Authenticated training and inference endpoints.
- Market-regime detection (trending, ranging, high volatility).
- Purged expanding-window walk-forward evaluation with spread, commission and slippage assumptions.
- Trading metrics: expectancy, profit factor, drawdown, turnover and exposure.
- A fail-closed risk-policy function that does not place orders.

## Run locally

Use Python 3.12 on a supported Linux or Windows host:

```sh
python -m venv .venv
# Windows: .venv\\Scripts\\activate
# Linux: source .venv/bin/activate
pip install -r requirements.txt
```

Set a long random `PASSPOINT_AI_SERVICE_KEY` and optionally `PASSPOINT_MODEL_PATH`, then run:

```sh
uvicorn app:app --host 127.0.0.1 --port 8100
```

Do not expose this service directly to the public internet. Put it behind a private authenticated service network. Never put the service key in browser code.

## API

- `GET /health`: service and model readiness; no trading execution.
- `POST /v1/train`: authenticated model training using timestamped OHLCV bars.
- `POST /v1/analyze`: authenticated inference using timestamped OHLCV bars, including market-regime context.
- `POST /v1/evaluate`: authenticated multi-fold walk-forward evaluation with explicit cost assumptions.

The first implementation requires at least 500 complete labelled samples after feature preparation. It returns holdout classification metrics, but those metrics are not proof of profitability. Production evaluation still needs walk-forward folds, realistic spread/slippage/commission modelling, out-of-sample periods, broker-specific validation and ongoing drift monitoring.

## Important limitations

- The service does not fetch market data. A verified market-data adapter must supply it.
- It does not submit, modify or close broker orders.
- The current model is a baseline ensemble, not a claim of state-of-the-art performance.
- Each instrument/timeframe has its own model artifact; an untrained or unreviewed instrument/timeframe returns no prediction.
- No model is approved for live execution by this service. `live_execution_approved` is always false.
- Keep datasets and model artifacts versioned and record their provenance before production use.
- Never deploy model training as an unauthenticated public endpoint.
