from __future__ import annotations

from typing import Any

import numpy as np
import pandas as pd


def validate_timestamped_bars(items: list[Any]) -> pd.DataFrame:
    """Preserve source order and reject duplicate or non-chronological timestamps."""
    if len(items) < 100:
        raise ValueError("At least 100 bars are required.")
    timestamps = [int(item.timestamp) for item in items]
    if any(ts <= 0 for ts in timestamps):
        raise ValueError("Bar timestamps must be positive Unix timestamps.")
    if any(current <= previous for previous, current in zip(timestamps, timestamps[1:])):
        raise ValueError("Bars must be strictly chronological with no duplicate timestamps.")
    rows = [item.model_dump() if hasattr(item, "model_dump") else dict(item) for item in items]
    frame = pd.DataFrame(rows)
    frame = frame.drop(columns=["timestamp"])
    for column in ("open", "high", "low", "close", "volume"):
        frame[column] = pd.to_numeric(frame[column], errors="coerce")
    if frame[["open", "high", "low", "close", "volume"]].isna().any().any():
        raise ValueError("Market bars contain missing or non-numeric OHLCV values.")
    if not np.isfinite(frame[["open", "high", "low", "close", "volume"]].to_numpy(dtype=float)).all():
        raise ValueError("Market bars contain non-finite OHLCV values.")
    if (frame.volume < 0).any():
        raise ValueError("Volume cannot be negative.")
    return frame.reset_index(drop=True)
