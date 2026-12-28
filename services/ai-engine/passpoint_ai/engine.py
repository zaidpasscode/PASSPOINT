from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingClassifier, RandomForestClassifier, VotingClassifier
from sklearn.metrics import accuracy_score, balanced_accuracy_score, log_loss, precision_score, recall_score
from sklearn.pipeline import Pipeline
from sklearn.impute import SimpleImputer
from sklearn.preprocessing import RobustScaler
from passpoint_ai.regimes import detect_market_regime

FEATURE_COLUMNS = [
    "return_1", "return_3", "return_6", "return_12",
    "ema_gap_8_21", "ema_gap_21_55", "rsi_14", "macd_norm",
    "macd_signal_norm", "atr_pct", "bb_position", "bb_width",
    "volume_z", "range_pct", "body_pct", "trend_strength",
]

@dataclass
class TrainingResult:
    model: Any
    metrics: dict[str, float]
    samples: int
    features: list[str]


def _validate_bars(bars: pd.DataFrame) -> pd.DataFrame:
    required = {"open", "high", "low", "close", "volume"}
    missing = required.difference(bars.columns)
    if missing:
        raise ValueError(f"Missing OHLCV fields: {', '.join(sorted(missing))}")
    frame = bars.copy()
    for column in required:
        frame[column] = pd.to_numeric(frame[column], errors="coerce")
    frame = frame.replace([np.inf, -np.inf], np.nan).dropna(subset=["open", "high", "low", "close"])
    if len(frame) < 100:
        raise ValueError("At least 100 valid chronological OHLCV bars are required.")
    if (frame[["open", "high", "low", "close"]] <= 0).any().any():
        raise ValueError("OHLC prices must be positive.")
    if (frame["high"] < frame[["open", "close", "low"]].max(axis=1)).any():
        raise ValueError("Invalid OHLC data: high is below another price.")
    if (frame["low"] > frame[["open", "close", "high"]].min(axis=1)).any():
        raise ValueError("Invalid OHLC data: low is above another price.")
    return frame.reset_index(drop=True)


def build_features(bars: pd.DataFrame) -> pd.DataFrame:
    df = _validate_bars(bars)
    close, high, low = df.close, df.high, df.low
    ema8 = close.ewm(span=8, adjust=False).mean()
    ema21 = close.ewm(span=21, adjust=False).mean()
    ema55 = close.ewm(span=55, adjust=False).mean()
    delta = close.diff()
    gain = delta.clip(lower=0).ewm(alpha=1/14, adjust=False).mean()
    loss = (-delta.clip(upper=0)).ewm(alpha=1/14, adjust=False).mean()
    rs = gain / loss.replace(0, np.nan)
    rsi = 100 - (100 / (1 + rs))
    ema12 = close.ewm(span=12, adjust=False).mean()
    ema26 = close.ewm(span=26, adjust=False).mean()
    macd = ema12 - ema26
    macd_signal = macd.ewm(span=9, adjust=False).mean()
    previous_close = close.shift(1)
    true_range = pd.concat([(high-low), (high-previous_close).abs(), (low-previous_close).abs()], axis=1).max(axis=1)
    atr = true_range.rolling(14).mean()
    mid = close.rolling(20).mean()
    std = close.rolling(20).std()
    upper, lower = mid + 2*std, mid - 2*std
    vol_mean = df.volume.rolling(30).mean()
    vol_std = df.volume.rolling(30).std()
    features = pd.DataFrame(index=df.index)
    for period in (1, 3, 6, 12):
        features[f"return_{period}"] = close.pct_change(period)
    features["ema_gap_8_21"] = (ema8-ema21)/close
    features["ema_gap_21_55"] = (ema21-ema55)/close
    features["rsi_14"] = rsi/100
    features["macd_norm"] = macd/close
    features["macd_signal_norm"] = macd_signal/close
    features["atr_pct"] = atr/close
    features["bb_position"] = (close-lower)/(upper-lower).replace(0, np.nan)
    features["bb_width"] = (upper-lower)/mid.replace(0, np.nan)
    features["volume_z"] = (df.volume-vol_mean)/vol_std.replace(0, np.nan)
    features["range_pct"] = (high-low)/close
    features["body_pct"] = (close-df.open)/close
    features["trend_strength"] = (ema8-ema55)/atr.replace(0, np.nan)
    return features.replace([np.inf, -np.inf], np.nan)


def make_model() -> Pipeline:
    ensemble = VotingClassifier(
        estimators=[
            ("hist_gradient", HistGradientBoostingClassifier(
                max_iter=180, learning_rate=0.05, max_leaf_nodes=15,
                l2_regularization=1.0, random_state=42
            )),
            ("random_forest", RandomForestClassifier(
                n_estimators=250, max_depth=7, min_samples_leaf=8,
                class_weight="balanced_subsample", n_jobs=-1, random_state=42
            )),
        ],
        voting="soft",
        weights=[2, 1],
    )
    return Pipeline([
        ("imputer", SimpleImputer(strategy="median", add_indicator=True)),
        ("scaler", RobustScaler()),
        ("ensemble", ensemble),
    ])


def train_walk_forward(bars: pd.DataFrame, horizon: int = 3, edge: float = 0.0002) -> TrainingResult:
    if horizon < 1 or horizon > 48:
        raise ValueError("Prediction horizon must be between 1 and 48 bars.")
    if edge < 0 or edge > 0.02:
        raise ValueError("Minimum directional edge must be between 0 and 0.02.")
    df = _validate_bars(bars)
    features = build_features(df)
    future_return = df.close.shift(-horizon) / df.close - 1
    labels = pd.Series(np.where(future_return > edge, 1, np.where(future_return < -edge, -1, 0)), index=df.index)
    dataset = features.join(labels.rename("target")).iloc[:-horizon].dropna()
    if len(dataset) < 500:
        raise ValueError("At least 500 complete labelled samples are required after feature preparation.")
    X, y = dataset[FEATURE_COLUMNS], dataset.target.astype(int)
    split = int(len(dataset) * 0.8)
    if split < 300 or len(dataset)-split < 100:
        raise ValueError("Insufficient chronological train/test samples.")
    # Purge the final horizon rows from training so their forward labels cannot
    # overlap the chronological holdout window.
    train_end = split - horizon
    if train_end < 300:
        raise ValueError("Insufficient training samples after the horizon purge.")
    if y.iloc[:train_end].nunique() < 2:
        raise ValueError("Training data contains fewer than two directional classes.")
    model = make_model()
    model.fit(X.iloc[:train_end], y.iloc[:train_end])
    test_x, test_y = X.iloc[split:], y.iloc[split:]
    predicted = model.predict(test_x)
    probabilities = model.predict_proba(test_x)
    classes = model.named_steps["ensemble"].classes_
    if not set(test_y.unique()).issubset(set(classes)):
        raise ValueError("Holdout contains a class absent from training; collect more representative data.")
    metrics = {
        "accuracy": float(accuracy_score(y.iloc[split:], predicted)),
        "balanced_accuracy": float(balanced_accuracy_score(y.iloc[split:], predicted)),
        "precision_macro": float(precision_score(y.iloc[split:], predicted, average="macro", zero_division=0)),
        "recall_macro": float(recall_score(y.iloc[split:], predicted, average="macro", zero_division=0)),
        "log_loss": float(log_loss(y.iloc[split:], probabilities, labels=classes)),
        "test_samples": float(len(y)-split),
    }
    return TrainingResult(model=model, metrics=metrics, samples=len(dataset), features=FEATURE_COLUMNS.copy())


def save_model(model: Any, path: str) -> None:
    destination = Path(path)
    destination.parent.mkdir(parents=True, exist_ok=True)
    temporary = destination.with_suffix(destination.suffix + ".tmp")
    joblib.dump(model, temporary)
    temporary.replace(destination)


def load_model(path: str) -> Any | None:
    source = Path(path)
    return joblib.load(source) if source.exists() else None


def predict_latest(model: Any, bars: pd.DataFrame) -> dict[str, Any]:
    features = build_features(bars)
    latest = features.iloc[[-1]][FEATURE_COLUMNS]
    probabilities = model.predict_proba(latest)[0]
    classes = model.named_steps["ensemble"].classes_
    ranked = sorted(zip(classes, probabilities), key=lambda item: item[1], reverse=True)
    direction, probability = ranked[0]
    labels = {-1: "SELL", 0: "HOLD", 1: "BUY"}
    return {
        "signal": labels[int(direction)],
        "model_probability": round(float(probability), 6),
        "class_probabilities": {labels[int(k)]: round(float(v), 6) for k, v in zip(classes, probabilities)},
        "bar_count": int(len(features)),
        "market_regime": detect_market_regime(bars),
        "model_status": "trained",
        "execution_authorized": False,
    }
