# PASSPOINT AI Engine

This is the first AI/ML foundation for PASSPOINT. It is an analysis and model-training service, not a broker, wallet, exchange or order-execution service.

## Capabilities in this milestone

- OHLCV input validation and chronological ordering.
- Feature engineering: returns, EMA relationships, RSI, MACD, ATR, Bollinger position/width, volume z-score, candle range/body and trend strength.
- Soft-voting ensemble using histogram gradient boosting and random forest.
- Future-horizon directional labels with a configurable minimum-return threshold.
- Chronological 80/20 holdout evaluation (never random train/test shuffling).
- Model persistence with atomic file replacement.
- Authenticated training and inference endpoints.
- Market-regime detection (trending, ranging, high volatility).\n- Purged expanding-window walk-forward evaluation with spread, commission and slippage assumptions.\n- Trading metrics: expectancy, profit factor, drawdown, turnover and exposure.\n- Strict timestamp and OHLCV data validation.\n- A fail-closed risk-policy function that does not place orders.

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
- `POST /v1/analyze`: authenticated inference using timestamped OHLCV bars, including market-regime context.\n- `POST /v1/evaluate`: authenticated multi-fold walk-forward evaluation with explicit cost assumptions.

The first implementation requires at least 500 complete labelled training samples after feature preparation. It returns holdout classification metrics, but those metrics are not proof of profitability. Production evaluation still needs walk-forward folds, realistic spread/slippage/commission modelling, out-of-sample periods, broker-specific validation and ongoing drift monitoring.

## Important limitations

- The service does not fetch market data. A verified broker/data adapter must supply it.
- It does not submit, modify or close broker orders.
- The current model is a baseline ensemble, not a claim of state-of-the-art performance.
- A model trained on one instrument/timeframe must not be assumed valid for another.
- No model is approved for live execution by this service. `live_execution_approved` is always false.
- Keep datasets and model artifacts versioned and record their provenance before production use.
- Never deploy model training as an unauthenticated public endpoint.
