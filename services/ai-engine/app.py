from __future__ import annotations

import os
import re
from pathlib import Path
from typing import Any

import pandas as pd
from fastapi import Depends, FastAPI, Header, HTTPException
from pydantic import BaseModel, Field

from passpoint_ai.engine import load_model, predict_latest, save_model, train_walk_forward
from passpoint_ai.evaluation import walk_forward_evaluate
from passpoint_ai.market_data import validate_timestamped_bars

MODEL_PATH = os.environ.get("PASSPOINT_MODEL_PATH", "var/models/passpoint-ensemble.joblib")
SERVICE_KEY = os.environ.get("PASSPOINT_AI_SERVICE_KEY", "")
SYMBOL_PATTERN = re.compile(r"^[A-Z0-9][A-Z0-9._-]{1,31}$")
SUPPORTED_TIMEFRAMES = {"1m", "5m", "15m", "30m", "1h", "4h", "1d"}

app = FastAPI(title="PASSPOINT AI Engine", version="0.3.0")


def model_path_for(symbol: str, timeframe: str, base_path: str | Path = MODEL_PATH) -> Path:
    """Return an isolated artifact path for one normalized instrument/timeframe."""
    normalized_symbol = symbol.strip().upper()
    normalized_timeframe = timeframe.strip().lower()
    if not SYMBOL_PATTERN.fullmatch(normalized_symbol):
        raise ValueError("Symbol contains unsupported characters.")
    if normalized_timeframe not in SUPPORTED_TIMEFRAMES:
        raise ValueError("Unsupported timeframe.")
    base = Path(base_path)
    suffix = base.suffix or ".joblib"
    stem = base.stem or "passpoint-ensemble"
    return base.with_name(f"{stem}.{normalized_symbol}.{normalized_timeframe}{suffix}")


class Bar(BaseModel):
    timestamp: int = Field(gt=0)
    open: float = Field(gt=0)
    high: float = Field(gt=0)
    low: float = Field(gt=0)
    close: float = Field(gt=0)
    volume: float = Field(ge=0)


class MarketRequest(BaseModel):
    symbol: str = Field(min_length=3, max_length=32, pattern=r"^[A-Za-z0-9][A-Za-z0-9._-]{1,31}$")
    timeframe: str = Field(pattern=r"^(1m|5m|15m|30m|1h|4h|1d)$")
    bars: list[Bar] = Field(min_length=100, max_length=10000)


class TrainRequest(MarketRequest):
    horizon: int = Field(default=3, ge=1, le=48)
    minimum_edge: float = Field(default=0.0002, ge=0, le=0.02)


class EvaluationRequest(MarketRequest):
    horizon: int = Field(default=3, ge=1, le=48)
    minimum_edge: float = Field(default=0.0002, ge=0, le=0.02)
    folds: int = Field(default=3, ge=2, le=5)
    spread_cost: float = Field(default=0.0001, ge=0, le=0.01)
    commission_cost: float = Field(default=0.0, ge=0, le=0.01)
    slippage_cost: float = Field(default=0.0001, ge=0, le=0.01)


def require_service_key(x_passpoint_ai_key: str = Header(default="")) -> None:
    if not SERVICE_KEY or x_passpoint_ai_key != SERVICE_KEY:
        raise HTTPException(status_code=401, detail="Invalid AI service credentials.")


def frame_from_bars(items: list[Bar]) -> pd.DataFrame:
    try:
        return validate_timestamped_bars(items)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@app.get("/health")
def health() -> dict[str, Any]:
    base = Path(MODEL_PATH)
    suffix = base.suffix or ".joblib"
    stem = base.stem or "passpoint-ensemble"
    model_count = len(list(base.parent.glob(f"{stem}.*.*{suffix}"))) if base.parent.exists() else 0
    return {
        "service": "PASSPOINT AI Engine",
        "version": "0.3.0",
        "status": "ready",
        "available_instrument_models": model_count,
        "model_scope": "one artifact per symbol and timeframe",
        "execution_enabled": False,
    }


@app.post("/v1/train", dependencies=[Depends(require_service_key)])
def train(request: TrainRequest) -> dict[str, Any]:
    try:
        artifact = model_path_for(request.symbol, request.timeframe)
        result = train_walk_forward(
            frame_from_bars(request.bars),
            horizon=request.horizon,
            edge=request.minimum_edge,
        )
        save_model(result.model, str(artifact))
        return {
            "status": "trained_pending_review",
            "symbol": request.symbol.upper(),
            "timeframe": request.timeframe,
            "model_id": artifact.name,
            "samples": result.samples,
            "features": result.features,
            "chronological_holdout_metrics": result.metrics,
            "live_execution_approved": False,
        }
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@app.post("/v1/evaluate", dependencies=[Depends(require_service_key)])
def evaluate(request: EvaluationRequest) -> dict[str, Any]:
    try:
        result = walk_forward_evaluate(
            frame_from_bars(request.bars),
            horizon=request.horizon,
            edge=request.minimum_edge,
            folds=request.folds,
            spread_cost=request.spread_cost,
            commission_cost=request.commission_cost,
            slippage_cost=request.slippage_cost,
        )
        return {
            "symbol": request.symbol.upper(),
            "timeframe": request.timeframe,
            **result,
        }
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@app.post("/v1/analyze", dependencies=[Depends(require_service_key)])
def analyze(request: MarketRequest) -> dict[str, Any]:
    try:
        artifact = model_path_for(request.symbol, request.timeframe)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    model = load_model(str(artifact))
    if model is None:
        raise HTTPException(
            status_code=409,
            detail=f"No reviewed model is available for {request.symbol.upper()} on {request.timeframe}.",
        )
    try:
        result = predict_latest(model, frame_from_bars(request.bars))
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return {
        "symbol": request.symbol.upper(),
        "timeframe": request.timeframe,
        "model_id": artifact.name,
        **result,
        "order_submitted": False,
    }
