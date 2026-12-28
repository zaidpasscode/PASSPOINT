import sys
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from passpoint_ai.engine import build_features
from passpoint_ai.evaluation import trading_metrics
from passpoint_ai.market_data import validate_timestamped_bars
from passpoint_ai.regimes import detect_market_regime
from passpoint_ai.risk import RiskLimits, validate_trade_intent


def sample_bars(count=350):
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
    assert len(features) == 350
    assert {"rsi_14", "macd_norm", "atr_pct", "bb_width"}.issubset(features.columns)
    assert np.isfinite(features.iloc[-1].to_numpy(dtype=float)).all()


def test_regime_detection_returns_known_state():
    bars = sample_bars(350)
    result = detect_market_regime(bars)
    assert result["regime"] in {"HIGH_VOLATILITY", "TRENDING", "RANGING"}
    assert 0 <= result["directional_efficiency"] <= 1


def test_trading_metrics_are_cost_aware_and_finite():
    result = trading_metrics([0.01, -0.005, 0.002], 10)
    assert result["trades"] == 3
    assert result["win_rate"] == pytest.approx(2 / 3)
    assert result["profit_factor"] == pytest.approx(2.4)
    assert np.isfinite(result["total_return"])


def test_timestamp_validation_rejects_unsorted_bars():
    class Bar:
        def __init__(self, timestamp, price):
            self.timestamp = timestamp
            self.price = price
        def model_dump(self):
            return {"timestamp": self.timestamp, "open": self.price, "high": self.price + .1,
                    "low": self.price - .1, "close": self.price, "volume": 10}
    bars = [Bar(i + 1, 10 + i) for i in range(100)]
    bars[20], bars[21] = bars[21], bars[20]
    with pytest.raises(ValueError, match="chronological"):
        validate_timestamped_bars(bars)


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


def test_timestamp_validation_rejects_invalid_candle_relationships():
    class Bar:
        def __init__(self, timestamp):
            self.timestamp = timestamp
        def model_dump(self):
            return {"timestamp": self.timestamp, "open": 10, "high": 9,
                    "low": 8, "close": 9, "volume": 10}
    with pytest.raises(ValueError, match="high is below"):
        validate_timestamped_bars([Bar(i + 1) for i in range(100)])


def test_risk_gate_fails_closed_on_non_finite_account_equity():
    allowed, reason = validate_trade_intent(
        account_equity=float("nan"), daily_realized_pnl=0, open_positions=0,
        trades_today=0, risk_fraction=0.005, limits=RiskLimits(),
        broker_connected=True, user_enabled_automation=True, model_approved=True,
    )
    assert not allowed
    assert "non-finite" in reason.lower()


def test_risk_gate_fails_closed_on_invalid_position_count():
    allowed, reason = validate_trade_intent(
        account_equity=1000, daily_realized_pnl=0, open_positions=-1,
        trades_today=0, risk_fraction=0.005, limits=RiskLimits(),
        broker_connected=True, user_enabled_automation=True, model_approved=True,
    )
    assert not allowed
    assert "count" in reason.lower()
