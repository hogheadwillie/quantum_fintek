"""Deterministic engine, KEM and provider transformation checks."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "apps" / "api"))

import base64
import hashlib
import pytest
from cryptography.fernet import Fernet
from pydantic import ValidationError
from app.core.pq_keys import generate_key, verify_key
from app.core.strategy import StrategyRequest, research_backtest
from app.api.routes.market import normalize_snapshots


@pytest.mark.parametrize("algorithm,size", [("ML-KEM-768",1184),("ML-KEM-1024",1568)])
def test_real_kem_keypairs(algorithm,size):
    cipher = Fernet(Fernet.generate_key())
    public, wrapped, fingerprint = generate_key(algorithm,cipher)
    assert len(base64.b64decode(public)) == size
    assert fingerprint == hashlib.sha256(base64.b64decode(public)).hexdigest()
    assert verify_key(algorithm,cipher,public,wrapped)
    with pytest.raises(Exception):
        verify_key(algorithm,Fernet(Fernet.generate_key()),public,wrapped)


def test_momentum_has_no_lookahead_and_drawdown_starts_at_initial_capital():
    result = research_backtest(StrategyRequest(returns=[[.1,-.1],[.1,-.1],[-.2,.5],[.1,.1]],
         weights=[.5,.5], strategy="momentum", lookback=2, rebalance_days=1, fee_bps=0, initial_capital=100))
    # At day 3, prior two days favor asset A; the strategy must suffer A's loss.
    assert result["strategy"]["equity"][3] == pytest.approx(80)
    assert result["strategy"]["max_drawdown"] == pytest.approx(-.2)
    first_loss = research_backtest(StrategyRequest(returns=[[-.1], [0]],weights=[1],fee_bps=0))
    assert first_loss["strategy"]["max_drawdown"] == pytest.approx(-.1)


def test_costs_and_invalid_inputs():
    spec = dict(returns=[[0,0],[0,0]],weights=[.5,.5],initial_capital=10000)
    assert research_backtest(StrategyRequest(**spec,fee_bps=10))["strategy"]["equity"][-1] == pytest.approx(9990)
    with pytest.raises(ValidationError):
        StrategyRequest(returns=[[0,0],[0]],weights=[.5,.5])


def test_snapshot_mapping_and_unavailable_symbols():
    quote = normalize_snapshots({"AAPL":{"latestTrade":{"p":100,"t":"2025-01-01T12:00:00Z"},
        "latestQuote":{"bp":99,"ap":101},"dailyBar":{"v":1000},"prevDailyBar":{"c":80}}},["AAPL","MSFT"])
    assert len(quote) == 1 and quote[0]["symbol"] == "AAPL"
    assert quote[0]["change_pct"] == pytest.approx(25)
    assert quote[0]["age_seconds"] > 0
