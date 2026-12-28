import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from passpoint_ai.engine import build_features
from passpoint_ai.risk import RiskLimits, validate_trade_intent


def sample_bars(count=300):
    rng = np.random.default_rng(7)
    returns = rng.normal(0.0001, 0.002, count)
    close = 1.1 * np.cumprod(1 + returns)
    open_ = np.r_[close[0], close[:-1]]
    spread = np.full(count, 0.0005)
    return pd.DataFrame({
        "open": open_,
        "high": np.maximum(open_, close) + spread,
        "low": np.minimum(open_, close) - spread,
        "close": close,
        "volume": rng.integers(100, 1000, count),
    })


def test_feature_engineering_shape_and_finiteness():
    features = build_features(sample_bars())
    assert len(features) == 300
    assert {"rsi_14", "macd_norm", "atr_pct", "bb_width"}.issubset(features.columns)
    assert np.isfinite(features.iloc[-1].to_numpy(dtype=float)).all()


def test_risk_gate_fails_closed_without_user_consent():
    allowed, reason = validate_trade_intent(
        account_equity=1000, daily_realized_pnl=0, open_positions=0,
        trades_today=0, risk_fraction=0.005, limits=RiskLimits(),
        broker_connected=True, user_enabled_automation=False, model_approved=True,
    )
    assert not allowed
    assert "enabled" in reason.lower()


def test_risk_gate_blocks_daily_loss_limit():
    allowed, _ = validate_trade_intent(
        account_equity=1000, daily_realized_pnl=-31, open_positions=0,
        trades_today=0, risk_fraction=0.005, limits=RiskLimits(),
        broker_connected=True, user_enabled_automation=True, model_approved=True,
    )
    assert not allowed
