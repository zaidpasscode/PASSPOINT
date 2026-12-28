import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/worker.js";

const env = {};
const request = (query, path = "/api/market-data/ticker") => new Request("https://passpoint.test" + path + "?" + query);

test("serves a validated Binance Spot quote", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({
    symbol: "BTCUSDT", lastPrice: "65000.12", bidPrice: "65000.10",
    askPrice: "65000.14", closeTime: 1770000000000
  }), { status: 200, headers: { "content-type": "application/json" } });
  try {
    const response = await worker.fetch(request("provider=BINANCE&symbol=BTCUSDT"), env);
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(body.price, "65000.12");
    assert.equal(body.product, "spot");
    assert.equal(body.live_execution_enabled, false);
  } finally {
    globalThis.fetch = original;
  }
});

test("rejects unsupported providers and invalid symbols", async () => {
  const unsupported = await worker.fetch(request("provider=POCKET_OPTION&symbol=EURUSD"), env);
  assert.equal(unsupported.status, 400);
  const invalid = await worker.fetch(request("provider=BINANCE&symbol=BTC%20USDT"), env);
  assert.equal(invalid.status, 400);
});

test("fails closed when provider data is malformed", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ lastPrice: "NaN" }), { status: 200 });
  try {
    const response = await worker.fetch(request("provider=BINANCE&symbol=BTCUSDT"), env);
    assert.equal(response.status, 502);
    assert.match((await response.json()).error, /invalid market prices/i);
  } finally {
    globalThis.fetch = original;
  }
});

test("reports upstream errors without fabricating a quote", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => new Response("unavailable", { status: 503 });
  try {
    const response = await worker.fetch(request("provider=BINANCE&symbol=BTCUSDT"), env);
    assert.equal(response.status, 502);
    assert.equal((await response.json()).price, undefined);
  } finally {
    globalThis.fetch = original;
  }
});


test("returns normalized chronological OHLCV candles", async () => {
  const original = globalThis.fetch;
  const rows = Array.from({ length: 120 }, (_, i) => {
    const price = 100 + i;
    return [1700000000000 + i * 60000, String(price), String(price + 2),
      String(price - 2), String(price + 1), "12.5"];
  });
  globalThis.fetch = async () => new Response(JSON.stringify(rows), { status: 200 });
  try {
    const response = await worker.fetch(
      request("provider=BINANCE&symbol=BTCUSDT&interval=1m&limit=120", "/api/market-data/candles"), env
    );
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(body.candles.length, 120);
    assert.equal(body.candles[0].timestamp, 1700000000000);
    assert.equal(body.candles[119].close, 220);
  } finally {
    globalThis.fetch = original;
  }
});

test("rejects malformed OHLCV candle history", async () => {
  const original = globalThis.fetch;
  const rows = Array.from({ length: 100 }, (_, i) => [
    1700000000000 + i * 60000, "100", "99", "98", "101", "5"
  ]);
  globalThis.fetch = async () => new Response(JSON.stringify(rows), { status: 200 });
  try {
    const response = await worker.fetch(
      request("provider=BINANCE&symbol=BTCUSDT&interval=1m&limit=100", "/api/market-data/candles"), env
    );
    assert.equal(response.status, 502);
    assert.match((await response.json()).error, /malformed OHLCV/i);
  } finally {
    globalThis.fetch = original;
  }
});
