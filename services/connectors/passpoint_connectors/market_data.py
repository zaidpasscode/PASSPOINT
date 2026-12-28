"""Public market-data adapters. No credentials, account access or order placement here."""
from __future__ import annotations
from dataclasses import asdict, dataclass
import json
from typing import Callable
from urllib.request import Request, urlopen

class ProviderUnavailable(RuntimeError):
    pass

@dataclass(frozen=True)
class Quote:
    provider: str
    symbol: str
    price: str
    bid: str | None
    ask: str | None
    timestamp_ms: int | None
    source: str

Transport = Callable[[str], dict]

def _http_json(url: str) -> dict:
    request = Request(url, headers={"User-Agent": "PASSPOINT/0.1 public-market-data"})
    with urlopen(request, timeout=8) as response:
        return json.loads(response.read().decode("utf-8"))

class PublicMarketDataClient:
    """Read-only public ticker client with injectable transport for deterministic tests."""
    def __init__(self, transport: Transport = _http_json):
        self.transport = transport

    def ticker(self, provider: str, symbol: str) -> dict:
        symbol = symbol.strip().upper()
        if not symbol or len(symbol) > 40:
            raise ValueError("A valid symbol is required")
        if provider == "binance":
            data = self.transport(f"https://api.binance.com/api/v3/ticker/price?symbol={symbol}")
            return asdict(Quote(provider, symbol, str(data["price"]), None, None, None, "Binance Spot REST public ticker"))
        if provider == "bybit":
            data = self.transport(f"https://api.bybit.com/v5/market/tickers?category=spot&symbol={symbol}")
            rows = data.get("result", {}).get("list", [])
            if data.get("retCode") != 0 or not rows:
                raise ProviderUnavailable(f"Bybit returned no spot ticker for {symbol}")
            row = rows[0]
            return asdict(Quote(provider, symbol, str(row["lastPrice"]), row.get("bid1Price"), row.get("ask1Price"), int(row["ts"]) if row.get("ts") else None, "Bybit V5 public market REST"))
        if provider == "okx":
            inst = symbol[:-4] + "-" + symbol[-4:] if symbol.endswith("USDT") else symbol
            data = self.transport(f"https://www.okx.com/api/v5/market/ticker?instId={inst}")
            rows = data.get("data", [])
            if data.get("code") != "0" or not rows:
                raise ProviderUnavailable(f"OKX returned no ticker for {inst}")
            row = rows[0]
            return asdict(Quote(provider, inst, str(row["last"]), row.get("bidPx"), row.get("askPx"), int(row["ts"]) if row.get("ts") else None, "OKX public market REST"))
        if provider == "kraken":
            pair = symbol
            data = self.transport(f"https://api.kraken.com/0/public/Ticker?pair={pair}")
            if data.get("error"):
                raise ProviderUnavailable("Kraken ticker request failed: " + ", ".join(data["error"]))
            rows = data.get("result", {})
            if not rows:
                raise ProviderUnavailable(f"Kraken returned no ticker for {pair}")
            row = next(iter(rows.values()))
            return asdict(Quote(provider, pair, str(row["c"][0]), row["b"][0], row["a"][0], None, "Kraken public REST ticker"))
        if provider == "coinbase_exchange":
            product = symbol[:-3] + "-" + symbol[-3:] if symbol.endswith("USD") else symbol
            data = self.transport(f"https://api.exchange.coinbase.com/products/{product}/ticker")
            return asdict(Quote(provider, product, str(data["price"]), data.get("bid"), data.get("ask"), None, "Coinbase Exchange public REST ticker"))
        raise ProviderUnavailable(f"No public market-data adapter is implemented for {provider}")

    def account(self, provider: str) -> None:
        raise ProviderUnavailable("Private account access is not implemented. Connect only through the future encrypted authorization flow.")

    def place_order(self, provider: str, *_args, **_kwargs) -> None:
        raise ProviderUnavailable("Order execution is deliberately disabled until authentication, risk checks, idempotency and reconciliation are implemented and tested.")
