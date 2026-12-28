# PASSPOINT MT5 Demo Bridge

This is the first broker adapter for the PASSPOINT hybrid architecture. It runs as a Python service on a **Windows machine/VPS with MetaTrader 5 terminal installed and logged into a broker DEMO account**.

## Safety boundary

- This adapter is demo-only. It refuses to operate unless the MT5 terminal reports `ACCOUNT_TRADE_MODE_DEMO`.
- `PASSPOINT_ENVIRONMENT` must be `DEMO`; the service refuses other values.
- The service has no broker password or account-login endpoint. Log into the MT5 terminal locally.
- It has no withdrawal capability.
- Orders require a symbol allow-list, volume ceiling, stop loss, take profit and per-minute rate limit.
- Keep the bridge private. Do not expose its port directly to the public internet. Put it behind an authenticated private tunnel/gateway and restrict inbound traffic.
- The shared service key is a server-to-server credential. Store it in a secret manager, never in frontend code, D1, source control or logs.

## Local setup (Windows)

1. Install the official MetaTrader 5 desktop terminal and log into a DEMO account.
2. Install Python 3.11 (64-bit).
3. Create a virtual environment and install `requirements.txt`.
4. Copy `.env.example` to `.env`; set a long random `PASSPOINT_SERVICE_KEY`.
5. Set `PASSPOINT_ENVIRONMENT=DEMO` and configure `MT5_ALLOWED_SYMBOLS` to symbols available on the selected broker.
6. Start the service on loopback only:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
$env:PASSPOINT_SERVICE_KEY="replace-with-a-long-random-secret"
$env:PASSPOINT_ENVIRONMENT="DEMO"
uvicorn app:app --host 127.0.0.1 --port 8788
```

7. Check `http://127.0.0.1:8788/health`. Authenticated endpoints require the `X-Passpoint-Service-Key` header.

## Endpoints

- `GET /health` — service configuration status.
- `GET /v1/account` — demo account metadata.
- `GET /v1/symbols` — configured allow-listed symbols available in the terminal.
- `GET /v1/market/{symbol}/tick` — current bid/ask.
- `GET /v1/positions` — open positions.
- `POST /v1/demo-orders` — demo market order with mandatory stop loss and take profit.

Example demo order body:

```json
{
  "client_order_id": "pp-demo-00000001",
  "symbol": "EURUSD",
  "side": "BUY",
  "volume": 0.01,
  "stop_loss": 1.07000,
  "take_profit": 1.08000
}
```

Prices, symbol names, minimum volume, volume step, filling policy and trading sessions differ by broker. Validate those specifications before enabling orders for a particular broker. The initial implementation uses a conservative fixed allow-list and volume cap.

## Current scope

This bridge is an integration foundation, not a trained profitable trading bot. It does not implement model inference, autonomous strategy selection, multi-user terminal isolation, production OAuth, or real-money trading. Those are separate milestones and require testing, security review and applicable regulatory approval.
