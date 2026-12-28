from __future__ import annotations

import os
from typing import Any

import pandas as pd
from fastapi import Depends, FastAPI, Header, HTTPException
from pydantic import BaseModel, Field

from passpoint_ai.engine import load_model, predict_latest, save_model, train_walk_forward

MODEL_PATH = os.environ.get("PASSPOINT_MODEL_PATH", "var/models/passpoint-ensemble.joblib")
SERVICE_KEY = os.environ.get("PASSPOINT_AI_SERVICE_KEY", "")

app = FastAPI(title="PASSPOINT AI Engine", version="0.1.0")


class Bar(BaseModel):
    timestamp: int
    open: float = Field(gt=0)
    high: float = Field(gt=0)
    low: float = Field(gt=0)
    close: float = Field(gt=0)
    volume: float = Field(ge=0)


class MarketRequest(BaseModel):
    symbol: str = Field(min_length=3, max_length=32)
    timeframe: str = Field(min_length=1, max_length=8)
    bars: list[Bar] = Field(min_length=100, max_length=10000)


class TrainRequest(MarketRequest):
    horizon: int = Field(default=3, ge=1, le=48)
    minimum_edge: float = Field(default=0.0002, ge=0, le=0.02)


def require_service_key(x_passpoint_ai_key: str = Header(default="")) -> None:
    if not SERVICE_KEY or x_passpoint_ai_key != SERVICE_KEY:
        raise HTTPException(status_code=401, detail="Invalid AI service credentials.")


def frame_from_bars(items: list[Bar]) -> pd.DataFrame:
    ordered = sorted(items, key=lambda item: item.timestamp)
    if len({item.timestamp for item in ordered}) != len(ordered):
        raise HTTPException(status_code=422, detail="Bar timestamps must be unique.")
    return pd.DataFrame([item.model_dump() for item in ordered]).drop(columns=["timestamp"])


@app.get("/health")
def health() -> dict[str, Any]:
    model = load_model(MODEL_PATH)
    return {
        "service": "PASSPOINT AI Engine",
        "status": "ready",
        "model_loaded": model is not None,
        "execution_enabled": False,
    }


@app.post("/v1/train", dependencies=[Depends(require_service_key)])
def train(request: TrainRequest) -> dict[str, Any]:
    try:
        result = train_walk_forward(
            frame_from_bars(request.bars),
            horizon=request.horizon,
            edge=request.minimum_edge,
        )
        save_model(result.model, MODEL_PATH)
        return {
            "status": "trained_pending_review",
            "symbol": request.symbol.upper(),
            "timeframe": request.timeframe,
            "samples": result.samples,
            "features": result.features,
            "chronological_holdout_metrics": result.metrics,
            "live_execution_approved": False,
        }
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@app.post("/v1/analyze", dependencies=[Depends(require_service_key)])
def analyze(request: MarketRequest) -> dict[str, Any]:
    model = load_model(MODEL_PATH)
    if model is None:
        raise HTTPException(status_code=409, detail="No trained model is available. Train and review a model first.")
    try:
        result = predict_latest(model, frame_from_bars(request.bars))
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return {
        "symbol": request.symbol.upper(),
        "timeframe": request.timeframe,
        **result,
        "order_submitted": False,
    }
