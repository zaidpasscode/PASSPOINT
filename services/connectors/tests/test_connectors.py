import unittest

from passpoint_connectors.market_data import (
    PublicMarketDataClient,
    ProviderUnavailable,
)
from passpoint_connectors.registry import get_provider, list_providers


class ConnectorTests(unittest.TestCase):
    def test_provider_directory_includes_crypto_and_forex(self):
        providers = {p["id"]: p for p in list_providers()}
        self.assertTrue({
            "binance", "bybit", "okx", "kraken", "coinbase_exchange",
            "ctrader_open_api", "oanda_v20",
        }.issubset(providers))
        self.assertIn("forex", get_provider("oanda_v20").asset_classes)
        for provider_id in ("binance", "bybit", "okx", "kraken", "coinbase_exchange"):
            self.assertEqual(providers[provider_id]["implemented_products"], ("spot",))
            self.assertEqual(providers[provider_id]["order_execution"], "not_implemented")

    def test_binance_public_ticker(self):
        client = PublicMarketDataClient(lambda _url: {"symbol": "BTCUSDT", "price": "65000.10"})
        quote = client.ticker("binance", "btcusdt")
        self.assertEqual(quote["price"], "65000.10")
        self.assertEqual(quote["provider"], "binance")

    def test_bybit_public_ticker(self):
        payload = {
            "retCode": 0,
            "time": 1770000000000,
            "result": {"list": [{
                "lastPrice": "65001", "bid1Price": "65000",
                "ask1Price": "65002", "ts": "1770000000000",
            }]},
        }
        quote = PublicMarketDataClient(lambda _url: payload).ticker("bybit", "BTCUSDT")
        self.assertEqual(quote["price"], "65001")
        self.assertEqual(quote["timestamp_ms"], 1770000000000)

    def test_native_symbol_formats_are_not_guessed(self):
        seen = []
        client = PublicMarketDataClient(lambda url: seen.append(url) or {"code": "0", "data": [{
            "last": "65000", "bidPx": "64999", "askPx": "65001", "ts": "1770000000000",
        }]})
        quote = client.ticker("okx", "btc-usdt")
        self.assertEqual(quote["symbol"], "BTC-USDT")
        self.assertIn("instId=BTC-USDT", seen[0])

    def test_rejects_malformed_or_non_positive_prices(self):
        for payload in ({"price": "NaN"}, {"price": "-1"}, {}, {"price": "not-a-number"}):
            with self.subTest(payload=payload):
                client = PublicMarketDataClient(lambda _url, value=payload: value)
                with self.assertRaises(ProviderUnavailable):
                    client.ticker("binance", "BTCUSDT")

    def test_rejects_invalid_symbols(self):
        client = PublicMarketDataClient(lambda _url: {"price": "1"})
        for symbol in ("", "BTC USDT", "x" * 41):
            with self.subTest(symbol=symbol):
                with self.assertRaises(ValueError):
                    client.ticker("binance", symbol)

    def test_private_trading_is_not_falsely_enabled(self):
        client = PublicMarketDataClient(lambda _url: {})
        with self.assertRaises(ProviderUnavailable):
            client.account("binance")
        with self.assertRaises(ProviderUnavailable):
            client.place_order("binance", symbol="BTCUSDT", side="BUY")


if __name__ == "__main__":
    unittest.main()
