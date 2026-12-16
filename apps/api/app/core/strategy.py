"""Long-only research backtests with lagged signals and explicit turnover costs."""
from __future__ import annotations

import numpy as np

from pydantic import BaseModel, ConfigDict, Field, model_validator
from typing import Literal


class StrategyRequest(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)
    returns: list[list[float]] = Field(min_length=2, max_length=2520)
    strategy: Literal["fixed", "momentum"] = "fixed"
    weights: list[float] = Field(min_length=1, max_length=20)
    lookback: int = Field(21, ge=2, le=252)
    rebalance_days: int = Field(21, ge=1, le=252)
    fee_bps: float = Field(5, ge=0, le=100)
    initial_capital: float = Field(100000, gt=0, le=1e9)
    confidence: float = Field(.95, ge=.9, le=.99)

    @model_validator(mode="after")
    def validate_matrix(self):
        n = len(self.weights)
        if any(w < 0 for w in self.weights) or abs(sum(self.weights) - 1) > 1e-6:
            raise ValueError("Weights must be nonnegative and sum to 1")
        if any(len(row) != n or any(r <= -1 or r > 1 for r in row) for row in self.returns):
            raise ValueError("Rows must match weights; daily returns must be > -1 and <= 1")
        if self.strategy == "momentum" and self.lookback >= len(self.returns):
            raise ValueError("Momentum lookback must be shorter than the sample")
        return self


def simulate(body: StrategyRequest, benchmark: bool = False) -> dict:
    matrix = np.asarray(body.returns, dtype=float)
    n = matrix.shape[1]
    target = np.ones(n) / n if benchmark else np.array(body.weights, dtype=float)
    # Start in cash; initial investment charges one-way turnover of 100%.
    holdings = np.zeros(n)
    equity = [body.initial_capital]
    turnover_total, fees = 0.0, 0.0
    for t, row in enumerate(matrix):
        if t == 0 or t % body.rebalance_days == 0:
            desired = target
            if not benchmark and body.strategy == "momentum" and t >= body.lookback:
                # The signal uses only rows strictly before this period.
                gains = np.sum(np.log1p(matrix[t-body.lookback:t]), axis=0)
                desired = np.zeros(n)
                desired[int(np.argmax(gains))] = 1.0
            turnover = 1.0 if t == 0 else float(np.abs(desired - holdings).sum() / 2)
            fee = equity[-1] * turnover * body.fee_bps / 10000
            turnover_total += turnover
            fees += fee
            holdings = desired.copy()
        else:
            fee = 0.0
        gross = float(holdings @ (1 + row))
        equity.append((equity[-1] - fee) * gross)
        holdings = holdings * (1 + row) / gross
    series = np.asarray(equity)
    if not np.isfinite(series).all() or np.any(series <= 0):
        raise ValueError("Equity outside supported numeric range")
    daily = np.diff(series) / series[:-1]
    dd = series / np.maximum.accumulate(series) - 1
    vol = float(np.std(daily, ddof=1))
    cutoff = float(np.quantile(daily, 1 - body.confidence))
    annualized = float(np.expm1(np.log(series[-1] / series[0]) * 252 / len(daily)))
    if not np.isfinite(annualized):
        raise ValueError("Annualized return outside supported numeric range")
    return {"equity": series.tolist(), "drawdown": dd.tolist(), "total_return": float(series[-1]/series[0]-1),
            "annualized_return": annualized, "annualized_volatility": vol * np.sqrt(252),
            "sharpe": float(np.mean(daily) / vol * np.sqrt(252)) if vol else 0.0,
            "max_drawdown": float(dd.min()), "var": max(0.0, -cutoff),
            "cvar": max(0.0, -float(daily[daily <= cutoff].mean())),
            "turnover": turnover_total, "fees": fees, "final_weights": holdings.tolist()}


def research_backtest(body: StrategyRequest) -> dict:
    return {"strategy": simulate(body), "benchmark": simulate(body, benchmark=True),
            "periods": len(body.returns), "confidence": body.confidence}
