"""Explicitly external stock snapshots, no simulated fallback."""
from datetime import datetime, timezone
import math
import re
from typing import Any

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query

from app.api.deps import get_current_payload
from app.core.config import get_settings
from app.identity.security import TokenPayload

router = APIRouter(prefix="/market", tags=["external-market-data"])
SNAPSHOT_URL = "https://data.alpaca.markets/v2/stocks/snapshots"


def parse_symbols(raw: str) -> list[str]:
    symbols = list(dict.fromkeys(s.strip().upper() for s in raw.split(",")))
    if not 1 <= len(symbols) <= 20 or any(not re.fullmatch(r"[A-Z][A-Z0-9.\-]{0,11}", s) for s in symbols):
        raise HTTPException(422, "Enter 1–20 US stock symbols")
    return symbols


def normalize_snapshots(data: Any, symbols: list[str]) -> list[dict]:
    if not isinstance(data, dict):
        raise ValueError("Invalid provider response")
    quotes = []
    for symbol in symbols:
        snapshot = data.get(symbol)
        if not isinstance(snapshot, dict):
            continue
        trade = snapshot.get("latestTrade") or {}
        quote = snapshot.get("latestQuote") or {}
        bar = snapshot.get("dailyBar") or {}
        previous = (snapshot.get("prevDailyBar") or {}).get("c")
        def num(value):
            return float(value) if isinstance(value, (float, int)) and math.isfinite(value) else None
        price = num(trade.get("p"))
        timestamp = trade.get("t")
        if price is None or price <= 0 or not isinstance(timestamp, str):
            continue
        try:
            stamp = datetime.fromisoformat(timestamp.replace("Z", "+00:00"))
            if stamp.tzinfo is None:
                continue
        except ValueError:
            continue
        prev = num(previous)
        quotes.append({"symbol": symbol, "last": price, "bid": num(quote.get("bp")), "ask": num(quote.get("ap")),
                       "volume": num(bar.get("v")), "change_pct": (price / prev - 1) * 100 if prev and prev > 0 else None,
                       "timestamp": stamp.isoformat(), "age_seconds": max(0, (datetime.now(timezone.utc)-stamp).total_seconds())})
    return quotes


@router.get("/status")
def market_status(_user: TokenPayload = Depends(get_current_payload)):
    s = get_settings()
    return {"configured": bool(s.alpaca_api_key_id.get_secret_value() and s.alpaca_api_secret_key.get_secret_value()),
            "provider": "Alpaca", "feed": s.alpaca_feed}


@router.get("/snapshots")
async def snapshots(symbols: str = Query("AAPL,MSFT,NVDA,SPY", max_length=260),
                    _user: TokenPayload = Depends(get_current_payload)):
    parsed = parse_symbols(symbols)
    settings = get_settings()
    key, secret = settings.alpaca_api_key_id.get_secret_value(), settings.alpaca_api_secret_key.get_secret_value()
    if not key or not secret:
        raise HTTPException(503, "External market-data credentials are not configured")
    try:
        async with httpx.AsyncClient(timeout=8.0, follow_redirects=False) as client:
            response = await client.get(SNAPSHOT_URL, params={"symbols": ",".join(parsed), "feed": settings.alpaca_feed},
                                        headers={"APCA-API-KEY-ID": key, "APCA-API-SECRET-KEY": secret})
            response.raise_for_status()
            quotes = normalize_snapshots(response.json(), parsed)
    except (httpx.HTTPError, ValueError, TypeError, AttributeError):
        raise HTTPException(502, "Market-data provider unavailable or feed not authorized") from None
    return {"provider": "Alpaca", "feed": settings.alpaca_feed, "received_at": datetime.now(timezone.utc),
            "quotes": quotes, "missing": [symbol for symbol in parsed if not any(q["symbol"] == symbol for q in quotes)]}
