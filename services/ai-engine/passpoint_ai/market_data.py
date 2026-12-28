from __future__ import annotations

from typing import Any

import numpy as np
import pandas as pd


def validate_timestamped_bars(items: list[Any]) -> pd.DataFrame:
    """Validate timestamp order, finite OHLCV values, and candle consistency."""
    if len(items) < 100:
        raise ValueError("At least 100 bars are required.")

    timestamps = []
    rows = []
    for item in items:
        raw_timestamp = getattr(item, "timestamp", None)
        if raw_timestamp is None and isinstance(item, dict):
            raw_timestamp = item.get("timestamp")
        if isinstance(raw_timestamp, bool) or not isinstance(raw_timestamp, (int, np.integer)):
            raise ValueError("Bar timestamps must be integer Unix timestamps.")
        timestamps.append(int(raw_timestamp))

        if hasattr(item, "model_dump"):
            rows.append(item.model_dump())
        elif hasattr(item, "dict"):
            rows.append(item.dict())
        else:
            rows.append(dict(item))

    if any(ts <= 0 for ts in timestamps):
        raise ValueError("Bar timestamps must be positive Unix timestamps.")
    if any(current <= previous for previous, current in zip(timestamps, timestamps[1:])):
        raise ValueError("Bars must be strictly chronological with no duplicate timestamps.")

    frame = pd.DataFrame(rows).drop(columns=["timestamp"], errors="ignore")
    required = ["open", "high", "low", "close", "volume"]
    missing = set(required).difference(frame.columns)
    if missing:
        raise ValueError(f"Missing OHLCV fields: {', '.join(sorted(missing))}")

    for column in required:
        frame[column] = pd.to_numeric(frame[column], errors="coerce")
    values = frame[required].to_numpy(dtype=float)
    if not np.isfinite(values).all():
        raise ValueError("Market bars contain missing, non-numeric, or non-finite OHLCV values.")
    if (frame[["open", "high", "low", "close"]] <= 0).any().any():
        raise ValueError("OHLC prices must be positive.")
    if (frame["volume"] < 0).any():
        raise ValueError("Volume cannot be negative.")
    if (frame["high"] < frame[["open", "close", "low"]].max(axis=1)).any():
        raise ValueError("Invalid OHLC data: high is below another price.")
    if (frame["low"] > frame[["open", "close", "high"]].min(axis=1)).any():
        raise ValueError("Invalid OHLC data: low is above another price.")

    return frame.reset_index(drop=True)
