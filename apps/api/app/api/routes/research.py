"""Advanced backtests. All results are historical/user-supplied or simulated."""
from fastapi import APIRouter, Depends, HTTPException

from app.api.deps import require_roles
from app.core.strategy import StrategyRequest, research_backtest
from app.identity.security import TokenPayload

router = APIRouter(prefix="/research", tags=["research"])


@router.post("/backtest")
def backtest(body: StrategyRequest, _user: TokenPayload = Depends(require_roles("analyst", "quant"))):
    try:
        return research_backtest(body)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
