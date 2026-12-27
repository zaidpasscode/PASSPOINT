"""PASSPOINT MT5 demo bridge.

This service talks to a locally installed MetaTrader 5 terminal. It deliberately
refuses to read account details or place orders unless the terminal is connected
to a DEMO account. Do not expose this service directly to the public internet.
"""
from __future__ import annotations

import os
import time
from collections import deque
from typing import Literal

import MetaTrader5 as mt5
from fastapi import FastAPI, Header, HTTPException, Depends
from pydantic import BaseModel, Field, constr

SERVICE_KEY = os.environ.get("PASSPOINT_SERVICE_KEY", "")
ENVIRONMENT = os.environ.get("PASSPOINT_ENVIRONMENT", "DEMO").upper()
MT5_PATH = os.environ.get("MT5_PATH") or None
ALLOWED_SYMBOLS = {
    item.strip().upper()
    for item in os.environ.get("MT5_ALLOWED_SYMBOLS", "EURUSD,GBPUSD,USDJPY").split(",")
    if item.strip()
}
MAX_VOLUME = float(os.environ.get("MT5_MAX_VOLUME", "0.10"))
MAX_ORDERS_PER_MINUTE = int(os.environ.get("MT5_MAX_ORDERS_PER_MINUTE", "5"))
order_timestamps: deque[float] = deque()

app = FastAPI(title="PASSPOINT MT5 Demo Bridge", version="0.1.0")


def require_service_key(x_passpoint_service_key: str = Header(default="")) -> None:
    if not SERVICE_KEY or x_passpoint_service_key != SERVICE_KEY:
        raise HTTPException(status_code=401, detail="Invalid service credentials.")


def initialize_terminal() -> None:
    if ENVIRONMENT != "DEMO":
        raise HTTPException(status_code=503, detail="This bridge is locked to DEMO mode.")
    initialized = mt5.initialize(path=MT5_PATH) if MT5_PATH else mt5.initialize()
    if not initialized:
        raise HTTPException(status_code=503, detail=f"MT5 initialization failed: {mt5.last_error()}")


def demo_account():
    initialize_terminal()
    info = mt5.account_info()
    if info is None:
        mt5.shutdown()
        raise HTTPException(status_code=503, detail="No MT5 account is logged in.")
    if info.trade_mode != mt5.ACCOUNT_TRADE_MODE_DEMO:
        mt5.shutdown()
        raise HTTPException(status_code=403, detail="Real-money accounts are blocked by this demo bridge.")
    return info


class DemoOrder(BaseModel):
    client_order_id: constr(min_length=8, max_length=80)
    symbol: constr(min_length=3, max_length=32)
    side: Literal["BUY", "SELL"]
    volume: float = Field(gt=0, le=MAX_VOLUME)
    stop_loss: float = Field(gt=0)
    take_profit: float = Field(gt=0)
    deviation_points: int = Field(default=20, ge=0, le=100)


@app.get("/health")
def health():
    return {
        "service": "PASSPOINT MT5 Demo Bridge",
        "environment": ENVIRONMENT,
        "status": "ready" if ENVIRONMENT == "DEMO" and SERVICE_KEY else "misconfigured",
        "live_trading_enabled": False,
    }


@app.get("/v1/account", dependencies=[Depends(require_service_key)])
def account():
    info = demo_account()
    result = {
        "login": info.login,
        "server": info.server,
        "currency": info.currency,
        "balance": info.balance,
        "equity": info.equity,
        "margin_free": info.margin_free,
        "trade_mode": "DEMO",
    }
    mt5.shutdown()
    return result


@app.get("/v1/symbols", dependencies=[Depends(require_service_key)])
def symbols():
    demo_account()
    items = []
    for name in sorted(ALLOWED_SYMBOLS):
        info = mt5.symbol_info(name)
        if info is not None:
            items.append({"symbol": name, "visible": bool(info.visible), "digits": info.digits})
    mt5.shutdown()
    return {"symbols": items}


@app.get("/v1/market/{symbol}/tick", dependencies=[Depends(require_service_key)])
def tick(symbol: str):
    symbol = symbol.upper()
    if symbol not in ALLOWED_SYMBOLS:
        raise HTTPException(status_code=400, detail="Symbol is not allow-listed.")
    demo_account()
    if not mt5.symbol_select(symbol, True):
        mt5.shutdown()
        raise HTTPException(status_code=404, detail="Symbol is unavailable on this broker.")
    quote = mt5.symbol_info_tick(symbol)
    mt5.shutdown()
    if quote is None:
        raise HTTPException(status_code=503, detail="No quote is currently available.")
    return {"symbol": symbol, "bid": quote.bid, "ask": quote.ask, "time": quote.time}


@app.get("/v1/positions", dependencies=[Depends(require_service_key)])
def positions():
    demo_account()
    rows = mt5.positions_get()
    if rows is None:
        mt5.shutdown()
        raise HTTPException(status_code=503, detail="Could not retrieve positions.")
    result = [
        {"ticket": p.ticket, "symbol": p.symbol, "type": "BUY" if p.type == mt5.POSITION_TYPE_BUY else "SELL",
         "volume": p.volume, "price_open": p.price_open, "price_current": p.price_current,
         "sl": p.sl, "tp": p.tp, "profit": p.profit}
        for p in rows
    ]
    mt5.shutdown()
    return {"positions": result}


@app.post("/v1/demo-orders", dependencies=[Depends(require_service_key)])
def place_demo_order(order: DemoOrder):
    now = time.monotonic()
    while order_timestamps and now - order_timestamps[0] > 60:
        order_timestamps.popleft()
    if len(order_timestamps) >= MAX_ORDERS_PER_MINUTE:
        raise HTTPException(status_code=429, detail="Demo order rate limit reached.")
    symbol = order.symbol.upper()
    if symbol not in ALLOWED_SYMBOLS:
        raise HTTPException(status_code=400, detail="Symbol is not allow-listed.")
    info = demo_account()
    if order.volume > MAX_VOLUME:
        mt5.shutdown()
        raise HTTPException(status_code=400, detail="Requested volume exceeds configured limit.")
    if not mt5.symbol_select(symbol, True):
        mt5.shutdown()
        raise HTTPException(status_code=404, detail="Symbol is unavailable on this broker.")
    spec = mt5.symbol_info(symbol)
    quote = mt5.symbol_info_tick(symbol)
    if spec is None or quote is None:
        mt5.shutdown()
        raise HTTPException(status_code=503, detail="Symbol specification or quote unavailable.")
    price = quote.ask if order.side == "BUY" else quote.bid
    if order.side == "BUY" and not (order.stop_loss < price < order.take_profit):
        mt5.shutdown()
        raise HTTPException(status_code=400, detail="BUY orders require stop-loss < entry < take-profit.")
    if order.side == "SELL" and not (order.take_profit < price < order.stop_loss):
        mt5.shutdown()
        raise HTTPException(status_code=400, detail="SELL orders require take-profit < entry < stop-loss.")
    request = {
        "action": mt5.TRADE_ACTION_DEAL,
        "symbol": symbol,
        "volume": order.volume,
        "type": mt5.ORDER_TYPE_BUY if order.side == "BUY" else mt5.ORDER_TYPE_SELL,
        "price": price,
        "sl": order.stop_loss,
        "tp": order.take_profit,
        "deviation": order.deviation_points,
        "magic": 260001,
        "comment": "PASSPOINT DEMO",
        "type_time": mt5.ORDER_TIME_GTC,
        "type_filling": mt5.ORDER_FILLING_RETURN,
    }
    check = mt5.order_check(request)
    if check is None or check.retcode != 0:
        mt5.shutdown()
        raise HTTPException(status_code=400, detail={"message": "Broker rejected order check.", "retcode": getattr(check, "retcode", None)})
    result = mt5.order_send(request)
    mt5.shutdown()
    if result is None:
        raise HTTPException(status_code=502, detail="MT5 returned no execution result.")
    order_timestamps.append(now)
    return {
        "client_order_id": order.client_order_id,
        "broker_order_id": result.order,
        "deal_id": result.deal,
        "retcode": result.retcode,
        "comment": result.comment,
        "accepted": result.retcode == mt5.TRADE_RETCODE_DONE,
        "environment": "DEMO",
    }
