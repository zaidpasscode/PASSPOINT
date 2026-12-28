import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/worker.js";

const env = {};
const request = (query) => new Request("https://passpoint.test/api/market-data/ticker?" + query);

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
