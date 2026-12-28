import sys
from pathlib import Path

import pytest
from pydantic import ValidationError

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app import MarketRequest, model_path_for


def test_model_artifacts_are_isolated_by_symbol_and_timeframe(tmp_path):
    base = tmp_path / "models" / "passpoint-ensemble.joblib"
    btc = model_path_for("BTCUSDT", "1m", base)
    eth = model_path_for("ETH-USDT", "5m", base)
    assert btc != eth
    assert btc.name == "passpoint-ensemble.BTCUSDT.1m.joblib"
    assert eth.name == "passpoint-ensemble.ETH-USDT.5m.joblib"


@pytest.mark.parametrize("symbol", ["../secret", "BTC/USDT", "BTC USDT", ""])
def test_model_path_rejects_unsafe_symbols(tmp_path, symbol):
    with pytest.raises(ValueError):
        model_path_for(symbol, "1m", tmp_path / "model.joblib")


def test_model_path_rejects_unsupported_timeframes(tmp_path):
    with pytest.raises(ValueError):
        model_path_for("BTCUSDT", "2m", tmp_path / "model.joblib")


def test_market_request_restricts_symbol_and_timeframe_scope():
    bars = [
        {"timestamp": i + 1, "open": 100, "high": 102, "low": 99, "close": 101, "volume": 1}
        for i in range(100)
    ]
    with pytest.raises(ValidationError):
        MarketRequest(symbol="BTC/USDT", timeframe="1m", bars=bars)
    with pytest.raises(ValidationError):
        MarketRequest(symbol="BTCUSDT", timeframe="2m", bars=bars)
