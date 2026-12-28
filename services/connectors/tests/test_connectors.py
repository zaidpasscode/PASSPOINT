import unittest
from passpoint_connectors.market_data import PublicMarketDataClient, ProviderUnavailable
from passpoint_connectors.registry import get_provider, list_providers

class ConnectorTests(unittest.TestCase):
    def test_provider_directory_includes_crypto_and_forex(self):
        ids = {p["id"] for p in list_providers()}
        self.assertTrue({"binance", "bybit", "okx", "kraken", "coinbase_exchange", "ctrader_open_api", "oanda_v20"}.issubset(ids))
        self.assertIn("forex", get_provider("oanda_v20").asset_classes)

    def test_binance_public_ticker_normalizes_quote(self):
        client = PublicMarketDataClient(lambda url: {"symbol": "BTCUSDT", "price": "65000.10"})
        quote = client.ticker("binance", "btcusdt")
        self.assertEqual(quote["price"], "65000.10")
        self.assertEqual(quote["provider"], "binance")

    def test_bybit_public_ticker(self):
        payload = {"retCode": 0, "result": {"list": [{"lastPrice": "65001", "bid1Price": "65000", "ask1Price": "65002", "ts": "1770000000000"}]}}
        quote = PublicMarketDataClient(lambda _url: payload).ticker("bybit", "BTCUSDT")
        self.assertEqual(quote["price"], "65001")
        self.assertEqual(quote["timestamp_ms"], 1770000000000)

    def test_private_trading_is_not_falsely_enabled(self):
        client = PublicMarketDataClient(lambda _url: {})
        with self.assertRaises(ProviderUnavailable):
            client.place_order("binance", symbol="BTCUSDT", side="BUY")

if __name__ == "__main__":
    unittest.main()
