from __future__ import annotations

from dataclasses import dataclass
import math


@dataclass(frozen=True)
class RiskLimits:
    max_risk_fraction: float = 0.01
    max_daily_loss_fraction: float = 0.03
    max_open_positions: int = 3
    max_trades_per_day: int = 10


def validate_trade_intent(
    *,
    account_equity: float,
    daily_realized_pnl: float,
    open_positions: int,
    trades_today: int,
    risk_fraction: float,
    limits: RiskLimits,
    broker_connected: bool,
    user_enabled_automation: bool,
    model_approved: bool,
) -> tuple[bool, str]:
    """Fail-closed policy gate. It does not calculate or submit broker orders."""
    numeric_values = (
        account_equity,
        daily_realized_pnl,
        risk_fraction,
        limits.max_risk_fraction,
        limits.max_daily_loss_fraction,
    )
    if any(not isinstance(value, (int, float)) or not math.isfinite(value) for value in numeric_values):
        return False, "Risk inputs contain invalid or non-finite values."
    if (
        not isinstance(open_positions, int)
        or isinstance(open_positions, bool)
        or not isinstance(trades_today, int)
        or isinstance(trades_today, bool)
        or open_positions < 0
        or trades_today < 0
        or not isinstance(limits.max_open_positions, int)
        or not isinstance(limits.max_trades_per_day, int)
        or limits.max_open_positions < 1
        or limits.max_trades_per_day < 1
    ):
        return False, "Position or trade-count limits are invalid."
    if not 0 < limits.max_risk_fraction <= 1 or not 0 < limits.max_daily_loss_fraction <= 1:
        return False, "Configured risk limits are outside safe bounds."
    if not broker_connected:
        return False, "Broker connection is unavailable."
    if not user_enabled_automation:
        return False, "Automation has not been enabled by the account owner."
    if not model_approved:
        return False, "The model has not passed approval checks."
    if account_equity <= 0:
        return False, "Broker equity is invalid or unavailable."
    if not 0 < risk_fraction <= limits.max_risk_fraction:
        return False, "Requested risk exceeds the configured per-trade limit."
    if daily_realized_pnl <= -(account_equity * limits.max_daily_loss_fraction):
        return False, "Daily loss limit reached."
    if open_positions >= limits.max_open_positions:
        return False, "Maximum open-position limit reached."
    if trades_today >= limits.max_trades_per_day:
        return False, "Daily trade-count limit reached."
    return True, "Risk checks passed. Broker execution remains a separate authorized step."
