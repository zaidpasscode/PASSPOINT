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


## Container deployment

Build from the repository root:

```sh
docker build -t passpoint-ai-engine -f services/ai-engine/Dockerfile services/ai-engine
```

Run it on a private container host with a persistent volume mounted at `/data/models` and a protected environment file outside the repository:

```sh
docker run -d --name passpoint-ai-engine --restart unless-stopped \
  --env-file /secure/path/passpoint-ai.env \
  -v passpoint-ai-models:/data/models \
  -p 127.0.0.1:8100:8100 passpoint-ai-engine
```

The environment file must set a long random `PASSPOINT_AI_SERVICE_KEY`, `PASSPOINT_MODEL_PATH=/data/models/passpoint-ensemble.joblib`, and optionally `PORT=8100`. Do not commit that file or paste the key into chat. The persistent volume is required: model artifacts are stored separately for each symbol/timeframe and must survive container restarts.

For a remote host, expose the service only over HTTPS and restrict inbound access to the Cloudflare Worker where the host supports it. Configure the Worker variable `AI_ENGINE_URL` to the private service's HTTPS base URL and add `PASSPOINT_AI_SERVICE_KEY` as a Cloudflare Worker secret. The Worker proxy requires both; it returns an explicit unavailable response if either is missing. Never put the service key in frontend code.

A container build does not deploy the service or create a trained model. Train and review a separate model for each instrument/timeframe before analysis can return a prediction. Keep `/health` reachable to the platform health checker, but keep `/v1/train`, `/v1/analyze` and `/v1/evaluate` behind the service key and private network.

## Important limitations

- The service does not fetch market data. A verified market-data adapter must supply it.
- It does not submit, modify or close broker orders.
- The current model is a baseline ensemble, not a claim of state-of-the-art performance.
- Each instrument/timeframe has its own model artifact; an untrained or unreviewed instrument/timeframe returns no prediction.
- No model is approved for live execution by this service. `live_execution_approved` is always false.
- Keep datasets and model artifacts versioned and record their provenance before production use.
- Never deploy model training as an unauthenticated public endpoint.
