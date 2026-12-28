"""Truthful provider capability registry; catalogued does not mean connected."""
from dataclasses import asdict, dataclass


@dataclass(frozen=True)
class Provider:
    id: str
    name: str
    asset_classes: tuple[str, ...]
    integration: str
    market_data: str
    implemented_products: tuple[str, ...]
    account_access: str
    order_execution: str
    status: str
    docs: str


_PROVIDERS = [
    Provider("binance", "Binance", ("crypto_spot", "crypto_margin", "crypto_derivatives"), "official_rest_websocket", "public_rest_spot_only", ("spot",), "not_configured", "not_implemented", "public_market_data_adapter", "https://developers.binance.com/docs"),
    Provider("bybit", "Bybit", ("crypto_spot", "crypto_derivatives", "crypto_options"), "official_v5_rest_websocket", "public_rest_spot_only", ("spot",), "not_configured", "not_implemented", "public_market_data_adapter", "https://bybit-exchange.github.io/docs/v5/intro"),
    Provider("okx", "OKX", ("crypto_spot", "crypto_margin", "crypto_derivatives", "crypto_options"), "official_rest_websocket", "public_rest_spot_only", ("spot",), "not_configured", "not_implemented", "public_market_data_adapter", "https://www.okx.com/docs-v5/en/"),
    Provider("kraken", "Kraken", ("crypto_spot", "crypto_derivatives"), "official_rest_websocket_fix", "public_rest_spot_only", ("spot",), "not_configured", "not_implemented", "public_market_data_adapter", "https://docs.kraken.com/api/"),
    Provider("coinbase_exchange", "Coinbase Exchange", ("crypto_spot",), "official_rest_websocket", "public_rest_spot_only", ("spot",), "not_configured", "not_implemented", "public_market_data_adapter", "https://docs.cdp.coinbase.com/exchange/docs/welcome"),
    Provider("gate_io", "Gate.io", ("crypto_spot", "crypto_margin", "crypto_derivatives"), "official_api_v4_rest_websocket", "not_implemented", (), "requires_api_key_and_secret", "not_implemented", "catalogued_only", "https://www.gate.com/docs/developers/apiv4/en/"),
    Provider("kucoin", "KuCoin", ("crypto_spot", "crypto_margin", "crypto_derivatives"), "official_rest_websocket", "not_implemented", (), "requires_api_key_secret_passphrase", "not_implemented", "catalogued_only", "https://www.kucoin.com/docs-new"),
    Provider("bitget", "Bitget", ("crypto_spot", "crypto_margin", "crypto_derivatives"), "official_uta_rest_websocket", "not_implemented", (), "requires_api_key_secret_passphrase", "not_implemented", "catalogued_only", "https://www.bitget.com/api-doc/"),
    Provider("deribit", "Deribit", ("crypto_derivatives", "crypto_options"), "official_json_rpc_websocket_http_fix", "not_implemented", (), "requires_api_key_or_oauth", "not_implemented", "catalogued_only", "https://docs.deribit.com/"),
    Provider("hyperliquid", "Hyperliquid", ("crypto_spot", "crypto_derivatives"), "official_info_exchange_api_websocket", "not_implemented", (), "requires_wallet_signature_for_actions", "not_implemented", "catalogued_only", "https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api"),
    Provider("ctrader_open_api", "cTrader Open API", ("forex", "cfds", "crypto_cfds"), "official_oauth_open_api", "not_implemented", (), "requires_oauth_app", "not_implemented", "catalogued_only", "https://help.ctrader.com/open-api/"),
    Provider("metatrader5", "MetaTrader 5", ("forex", "cfds", "commodities", "crypto_cfds"), "hosted_terminal_gateway", "demo_prototype_only", (), "not_configured", "demo_only", "prototype_demo_only", "https://www.metatrader5.com/en/terminal/help/algotrading"),
    Provider("oanda_v20", "OANDA", ("forex", "commodities", "indices", "cfds"), "official_rest_streaming", "not_implemented", (), "requires_eligible_account_token", "not_implemented", "catalogued_only", "https://developer.oanda.com/rest-live-v20/introduction/"),
    Provider("ig", "IG", ("forex", "indices", "commodities", "crypto_cfds"), "official_rest_streaming", "not_implemented", (), "requires_api_key_account", "not_implemented", "catalogued_only", "https://labs.ig.com/"),
    Provider("interactive_brokers", "Interactive Brokers", ("forex", "stocks", "options", "futures"), "official_web_api_tws_fix", "not_implemented", (), "requires_gateway_or_oauth", "not_implemented", "catalogued_only", "https://www.interactivebrokers.com/campus/ibkr-api-page/"),
    Provider("saxo_openapi", "Saxo Bank", ("forex", "stocks", "options", "futures", "cfds"), "official_rest_websocket_oauth", "not_implemented", (), "requires_app_and_oauth", "not_implemented", "catalogued_only", "https://www.developer.saxo/openapi/learn"),
    Provider("fxcm", "FXCM", ("forex", "cfds"), "official_api_subject_to_account_access", "not_implemented", (), "requires_api_entitlement", "not_implemented", "catalogued_only", "https://www.fxcm.com/markets/algorithmic-trading/api-trading/"),
    Provider("forex_com", "FOREX.com", ("forex", "cfds"), "official_api_subject_to_approval", "not_implemented", (), "requires_api_approval", "not_implemented", "catalogued_only", "https://www.forex.com/en-us/trading-tools/api-trading/"),
]
PROVIDERS = {provider.id: provider for provider in _PROVIDERS}


def get_provider(provider_id: str) -> Provider:
    try:
        return PROVIDERS[provider_id]
    except KeyError as exc:
        raise KeyError(f"Unknown PASSPOINT provider: {provider_id}") from exc


def list_providers(asset_class: str | None = None) -> list[dict]:
    values = [
        provider for provider in _PROVIDERS
        if asset_class is None or asset_class in provider.asset_classes
    ]
    return [asdict(provider) for provider in values]
