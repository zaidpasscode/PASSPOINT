# PASSPOINT AI validation and market intelligence

## Market regimes

`passpoint_ai.regimes.detect_market_regime` classifies the latest available bars as HIGH_VOLATILITY, TRENDING or RANGING using ATR fraction, directional efficiency and EMA separation. The regime is context, not a trading signal or guarantee. It requires a minimum history and fails when inputs are unstable.

## Walk-forward validation

`passpoint_ai.evaluation.walk_forward_evaluate` uses expanding chronological training windows, purges the label horizon before each test fold and evaluates on later unseen data. The simulated strategy enters only on non-HOLD predictions and holds for a fixed horizon without overlapping its own positions.

The cost model accepts spread, commission and slippage as fractions of notional. It reports per-fold balanced accuracy and trade statistics: expectancy, win rate, profit factor, compounded return, maximum drawdown, trade Sharpe, exposure and turnover.

### Critical interpretation

This is a research-grade bar-based screening tool, not a broker fill simulator. Its forward-return proxy assumes a simplified signal-at-close convention and cannot fully model quote-side bid/ask, intrabar path, latency, financing, partial fills, rejected orders, market impact or broker-specific rules. Use conservative cost assumptions and compare against real broker demo execution. A good result is not proof of future profitability.

## Fail-safe requirements

- Market data must be timestamped, source-attributed and checked for gaps, duplicates, stale values and symbol mapping.
- Train separate models by instrument/timeframe unless transferability is demonstrated.
- Keep an untouched final test set outside tuning and walk-forward selection.
- Track data/model versions, model drift and regime-specific results.
- Live execution remains disabled until a separate model approval and broker-execution safety review.
