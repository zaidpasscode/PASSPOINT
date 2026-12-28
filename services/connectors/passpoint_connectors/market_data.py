"""Read-only public market-data adapters with strict response validation."""
from __future__ import annotations

from dataclasses import asdict, dataclass
from decimal import Decimal, InvalidOperation
import json
from typing import Callable
from urllib.error import HTTPError, URLError
from urllib.parse import quote
from urllib.request import Request, urlopen


class ProviderUnavailable(RuntimeError):
    """The provider could not return a usable public market-data response."""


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
    """Fetch one JSON response; never retry aggressively or hide provider errors."""
    request = Request(
        url,
        headers={
            "Accept": "application/json",
            "User-Agent": "PASSPOINT/0.2 public-market-data",
        },
    )
    try:
        with urlopen(request, timeout=8) as response:
            payload = json.loads(response.read().decode("utf-8"))
    except HTTPError as exc:
        raise ProviderUnavailable(f"Market-data provider returned HTTP {exc.code}") from exc
    except (URLError, TimeoutError, OSError) as exc:
        raise ProviderUnavailable("Market-data provider could not be reached") from exc
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise ProviderUnavailable("Market-data provider returned invalid JSON") from exc
    if not isinstance(payload, dict):
        raise ProviderUnavailable("Market-data provider returned an unexpected response")
    return payload


def _required_price(value: object, field: str = "price") -> str:
    try:
        number = Decimal(str(value))
    except (InvalidOperation, ValueError, TypeError) as exc:
        raise ProviderUnavailable(f"Provider response has an invalid {field}") from exc
    if not number.is_finite() or number <= 0:
        raise ProviderUnavailable(f"Provider response has an invalid {field}")
    return str(value)


def _optional_price(value: object, field: str) -> str | None:
    if value in (None, ""):
        return None
    return _required_price(value, field)


def _timestamp(value: object) -> int | None:
    if value in (None, ""):
        return None
    try:
        result = int(value)
    except (TypeError, ValueError) as exc:
        raise ProviderUnavailable("Provider response has an invalid timestamp") from exc
    if result <= 0:
        raise ProviderUnavailable("Provider response has an invalid timestamp")
    return result


def _native_symbol(symbol: str) -> str:
    """Keep provider-native product identifiers; do not guess pair conversions."""
    value = symbol.strip().upper()
    if not value or len(value) > 40 or any(ch.isspace() for ch in value):
        raise ValueError("A valid provider-native symbol is required")
    return value


class PublicMarketDataClient:
    """Read-only public ticker client with injectable transport for deterministic tests.

    Symbols must use each provider's native format:
    Binance/Bybit: BTCUSDT; OKX: BTC-USDT; Kraken: XBTUSD (or its
    provider-returned pair key); Coinbase Exchange: BTC-USD.
    """

    def __init__(self, transport: Transport = _http_json):
        self.transport = transport

    def ticker(self, provider: str, symbol: str) -> dict:
        symbol = _native_symbol(symbol)
        encoded = quote(symbol, safe="")

        if provider == "binance":
            data = self.transport(
                f"https://api.binance.com/api/v3/ticker/price?symbol={encoded}"
            )
            return asdict(Quote(
                provider, symbol, _required_price(data.get("price")),
                None, None, None, "Binance Spot REST public ticker",
            ))

        if provider == "bybit":
            data = self.transport(
                f"https://api.bybit.com/v5/market/tickers?category=spot&symbol={encoded}"
            )
            rows = data.get("result", {}).get("list", []) if isinstance(data.get("result"), dict) else []
            if data.get("retCode") != 0 or not rows or not isinstance(rows[0], dict):
                raise ProviderUnavailable(f"Bybit returned no spot ticker for {symbol}")
            row = rows[0]
            return asdict(Quote(
                provider, symbol, _required_price(row.get("lastPrice")),
                _optional_price(row.get("bid1Price"), "bid"),
                _optional_price(row.get("ask1Price"), "ask"),
                _timestamp(data.get("time") or row.get("ts")),
                "Bybit V5 Spot public market REST",
            ))

        if provider == "okx":
            data = self.transport(
                f"https://www.okx.com/api/v5/market/ticker?instId={encoded}"
            )
            rows = data.get("data", [])
            if data.get("code") != "0" or not rows or not isinstance(rows[0], dict):
                raise ProviderUnavailable(f"OKX returned no ticker for {symbol}")
            row = rows[0]
            return asdict(Quote(
                provider, symbol, _required_price(row.get("last")),
                _optional_price(row.get("bidPx"), "bid"),
                _optional_price(row.get("askPx"), "ask"),
                _timestamp(row.get("ts")), "OKX public market REST",
            ))

        if provider == "kraken":
            data = self.transport(
                f"https://api.kraken.com/0/public/Ticker?pair={encoded}"
            )
            errors = data.get("error", [])
            rows = data.get("result", {})
            if errors or not isinstance(rows, dict) or not rows:
                detail = ", ".join(str(item) for item in errors) if errors else "no ticker data"
                raise ProviderUnavailable(f"Kraken ticker request failed: {detail}")
            row = next(iter(rows.values()))
            if not isinstance(row, dict) or not row.get("c"):
                raise ProviderUnavailable(f"Kraken returned an invalid ticker for {symbol}")
            return asdict(Quote(
                provider, symbol, _required_price(row["c"][0]),
                _optional_price(row.get("b", [None])[0], "bid"),
                _optional_price(row.get("a", [None])[0], "ask"),
                None, "Kraken public REST ticker",
            ))

        if provider == "coinbase_exchange":
            data = self.transport(
                f"https://api.exchange.coinbase.com/products/{encoded}/ticker"
            )
            if not isinstance(data, dict):
                raise ProviderUnavailable("Coinbase returned an invalid ticker")
            return asdict(Quote(
                provider, symbol, _required_price(data.get("price")),
                _optional_price(data.get("bid"), "bid"),
                _optional_price(data.get("ask"), "ask"),
                None, "Coinbase Exchange public REST ticker",
            ))

        raise ProviderUnavailable(
            f"No public market-data adapter is implemented for {provider}"
        )

    def account(self, provider: str) -> None:
        raise ProviderUnavailable(
            "Private account access is not implemented. Use the future encrypted "
            "per-user authorization flow."
        )

    def place_order(self, provider: str, *_args, **_kwargs) -> None:
        raise ProviderUnavailable(
            "Order execution is disabled until authentication, risk checks, "
            "idempotency, reconciliation and provider contract tests are complete."
        )
