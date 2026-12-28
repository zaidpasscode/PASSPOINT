from __future__ import annotations

import numpy as np
import pandas as pd


def detect_market_regime(bars: pd.DataFrame, window: int = 20) -> dict[str, float | str]:
    """Classify the latest market context using only information available at the last bar."""
    required = {"high", "low", "close"}
    missing = required.difference(bars.columns)
    if missing:
        raise ValueError(f"Missing regime fields: {', '.join(sorted(missing))}")
    if window < 10:
        raise ValueError("Regime window must be at least 10 bars.")
    frame = bars.copy()
    for col in required:
        frame[col] = pd.to_numeric(frame[col], errors="coerce")
    frame = frame.replace([np.inf, -np.inf], np.nan).dropna(subset=list(required))
    if len(frame) < max(100, window * 3):
        raise ValueError("At least 100 valid bars are required for market-regime detection.")
    close, high, low = frame.close, frame.high, frame.low
    previous = close.shift(1)
    true_range = pd.concat([(high-low), (high-previous).abs(), (low-previous).abs()], axis=1).max(axis=1)
    atr_pct = (true_range.rolling(window).mean() / close).replace([np.inf, -np.inf], np.nan)
    returns = close.pct_change()
    path = returns.abs().rolling(window).sum()
    efficiency = (returns.rolling(window).sum().abs() / path.replace(0, np.nan)).clip(0, 1)
    ema_fast = close.ewm(span=8, adjust=False).mean()
    ema_slow = close.ewm(span=21, adjust=False).mean()
    trend_gap = ((ema_fast - ema_slow).abs() / close).replace([np.inf, -np.inf], np.nan)
    vol_reference = atr_pct.rolling(window * 5, min_periods=window * 2).quantile(0.75)
    latest_vol = float(atr_pct.iloc[-1])
    latest_eff = float(efficiency.iloc[-1])
    latest_gap = float(trend_gap.iloc[-1])
    threshold = float(vol_reference.iloc[-1]) if pd.notna(vol_reference.iloc[-1]) else float(atr_pct.median())
    if not np.isfinite([latest_vol, latest_eff, latest_gap, threshold]).all():
        raise ValueError("Insufficient stable observations to classify the current market regime.")
    if latest_vol > threshold:
        regime = "HIGH_VOLATILITY"
    elif latest_eff >= 0.35 and latest_gap >= float(trend_gap.median()):
        regime = "TRENDING"
    else:
        regime = "RANGING"
    return {
        "regime": regime,
        "atr_fraction": round(latest_vol, 8),
        "directional_efficiency": round(latest_eff, 6),
        "ema_trend_gap": round(latest_gap, 8),
    }
