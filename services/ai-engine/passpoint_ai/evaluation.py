from __future__ import annotations

from typing import Any

import numpy as np
import pandas as pd
from sklearn.metrics import balanced_accuracy_score

from passpoint_ai.engine import FEATURE_COLUMNS, _validate_bars, build_features, make_model


def trading_metrics(trade_returns: list[float], opportunities: int) -> dict[str, float | int | None]:
    values = np.asarray(trade_returns, dtype=float)
    if values.size == 0:
        return {
            "trades": 0, "win_rate": 0.0, "expectancy": 0.0,
            "profit_factor": None, "total_return": 0.0,
            "max_drawdown": 0.0, "trade_sharpe": 0.0,
            "exposure_fraction": 0.0, "turnover": 0,
        }
    equity = np.cumprod(1.0 + values)
    peaks = np.maximum.accumulate(np.r_[1.0, equity])[1:]
    drawdown = equity / peaks - 1.0
    gains = float(values[values > 0].sum())
    losses = float(-values[values < 0].sum())
    std = float(values.std(ddof=1)) if values.size > 1 else 0.0
    return {
        "trades": int(values.size),
        "win_rate": float((values > 0).mean()),
        "expectancy": float(values.mean()),
        "profit_factor": float(gains / losses) if losses > 0 else (None if gains == 0 else float("inf")),
        "total_return": float(equity[-1] - 1.0),
        "max_drawdown": float(drawdown.min()),
        "trade_sharpe": float(values.mean() / std * np.sqrt(values.size)) if std > 0 else 0.0,
        "exposure_fraction": float(min(1.0, values.size / max(1, opportunities))),
        "turnover": int(values.size),
    }


def walk_forward_evaluate(
    bars: pd.DataFrame,
    horizon: int = 3,
    edge: float = 0.0002,
    folds: int = 3,
    spread_cost: float = 0.0001,
    commission_cost: float = 0.0,
    slippage_cost: float = 0.0001,
) -> dict[str, Any]:
    """Expanding-window, purged evaluation; each simulated trade holds horizon bars."""
    if not 1 <= horizon <= 48:
        raise ValueError("Horizon must be between 1 and 48 bars.")
    if not 2 <= folds <= 5:
        raise ValueError("Walk-forward folds must be between 2 and 5.")
    costs = [spread_cost, commission_cost, slippage_cost]
    if any(not np.isfinite(v) or v < 0 or v > 0.01 for v in costs):
        raise ValueError("Each cost fraction must be finite and between 0 and 0.01.")
    df = _validate_bars(bars)
    features = build_features(df)
    forward_return = df.close.shift(-horizon) / df.close - 1.0
    labels = pd.Series(
        np.where(forward_return > edge, 1, np.where(forward_return < -edge, -1, 0)),
        index=df.index,
    )
    dataset = features.join(labels.rename("target")).join(forward_return.rename("forward_return"))
    dataset = dataset.iloc[:-horizon].dropna()
    if len(dataset) < 700:
        raise ValueError("At least 700 complete labelled samples are required for walk-forward evaluation.")
    block = len(dataset) // (folds + 2)
    first_test = block * 2
    if block < 100 or first_test - horizon < 300:
        raise ValueError("Not enough data for the requested number of walk-forward folds.")
    all_returns: list[float] = []
    fold_results: list[dict[str, Any]] = []
    total_opportunities = 0
    total_correct = 0
    total_test = 0
    total_cost = sum(costs)
    for fold in range(folds):
        test_start = first_test + fold * block
        test_end = min(len(dataset), test_start + block)
        train_end = test_start - horizon
        train = dataset.iloc[:train_end]
        test = dataset.iloc[test_start:test_end]
        if len(train) < 300 or len(test) < 50:
            continue
        X_train, y_train = train[FEATURE_COLUMNS], train.target.astype(int)
        X_test, y_test = test[FEATURE_COLUMNS], test.target.astype(int)
        if y_train.nunique() < 2:
            raise ValueError(f"Fold {fold + 1} training window has fewer than two classes.")
        model = make_model()
        model.fit(X_train, y_train)
        predictions = model.predict(X_test)
        balanced = float(balanced_accuracy_score(y_test, predictions))
        fold_returns: list[float] = []
        # Non-overlapping, horizon-length trades; entry occurs after the signal bar.
        for offset in range(0, len(test), horizon):
            signal = int(predictions[offset])
            if signal == 0:
                continue
            gross = float(test.forward_return.iloc[offset]) * signal
            fold_returns.append(gross - total_cost)
        total_correct += int((predictions == y_test).sum())
        total_test += len(y_test)
        total_opportunities += max(1, len(test) // horizon)
        all_returns.extend(fold_returns)
        fold_results.append({
            "fold": fold + 1,
            "training_samples": int(len(train)),
            "test_samples": int(len(test)),
            "balanced_accuracy": balanced,
            **trading_metrics(fold_returns, max(1, len(test) // horizon)),
        })
    if len(fold_results) != folds:
        raise ValueError("Not all walk-forward folds could be evaluated; collect more representative history.")
    return {
        "method": "expanding_window_purged_walk_forward",
        "folds": fold_results,
        "aggregate": {
            "test_samples": total_test,
            "accuracy": float(total_correct / total_test) if total_test else 0.0,
            **trading_metrics(all_returns, total_opportunities),
        },
        "assumptions": {
            "holding_horizon_bars": horizon,
            "round_trip_cost_fraction": total_cost,
            "spread_cost_fraction": spread_cost,
            "commission_cost_fraction": commission_cost,
            "slippage_cost_fraction": slippage_cost,
            "trade_timing": "signal at bar close; forward return proxy; not broker-executable fill simulation",
        },
        "live_execution_approved": False,
    }
