import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  cheapestWindow,
  consumerPrice,
  createPriceStore,
  currentPrice,
  formatTime,
  parseApiPrices,
  priceLevel,
  priceStore,
  SLOT_MS,
} from '../src/prices.js';
import { normalizeConfig } from '../src/config.js';
import { apiBody, installFakePriceService, T0 } from './helpers.js';

const config = normalizeConfig();

test('consumerPrice adds the markup then the VAT', () => {
  const price = consumerPrice(0.1, normalizeConfig({ markup: 0.02, vat_percent: 21 }));
  assert.ok(Math.abs(price - 0.1452) < 1e-9);
  assert.ok(consumerPrice(-0.05, normalizeConfig()) < 0, 'a negative market price stays negative');
});

test('priceLevel uses both thresholds, inclusive', () => {
  assert.equal(priceLevel(0.15, config), 'low');
  assert.equal(priceLevel(0.2, config), 'normal');
  assert.equal(priceLevel(0.3, config), 'high');
});

test('parseApiPrices expands hourly readings into four quarter-hour slots', () => {
  const slots = parseApiPrices(apiBody(T0, [0.1, 0.2]));
  assert.equal(slots.length, 8);
  assert.deepEqual(slots[0], [T0, 0.1]);
  assert.deepEqual(slots[4], [T0 + 3_600_000, 0.2]);
  assert.deepEqual(parseApiPrices({}), []);
  assert.deepEqual(parseApiPrices({ Prices: [{ readingDate: 'nope', price: 1 }] }), []);
});

test('cheapestWindow finds the cheapest run and ignores the past', () => {
  const prices = [0.3, 0.3, 0.1, 0.1, 0.3, 0.05];
  const slots = parseApiPrices(apiBody(T0, prices));
  const window = cheapestWindow(slots, 2, T0);
  assert.equal(window.start, T0 + 2 * 3_600_000);
  assert.equal(window.end, T0 + 4 * 3_600_000);
  assert.ok(Math.abs(window.average - 0.1) < 1e-9);
  // From hour 4 on, no 2-hour run fits in the remaining 2 hours but this one.
  assert.equal(cheapestWindow(slots, 2, T0 + 4 * 3_600_000).start, T0 + 4 * 3_600_000);
  assert.equal(cheapestWindow(slots, 3, T0 + 4 * 3_600_000), null);
  assert.equal(cheapestWindow(slots, 24, T0), null);
});

test('cheapestWindow does not bridge a gap in the prices', () => {
  const slots = [
    ...parseApiPrices(apiBody(T0, [0.1])),
    ...parseApiPrices(apiBody(T0 + 7_200_000, [0.1])),
  ];
  assert.equal(cheapestWindow(slots, 2, T0), null);
});

test('formatTime reads the Amsterdam clock', () => {
  assert.equal(formatTime(Date.parse('2026-03-10T10:00:00Z')), '11:00');
  assert.equal(formatTime(Date.parse('2026-07-10T10:00:00Z')), '12:00');
});

test('the store fetches once, then answers from its slots', async () => {
  const calls = installFakePriceService(apiBody(T0, [0.1, 0.2, 0.3]));
  await priceStore.ensure(T0, T0 + 3 * 3_600_000);
  await priceStore.ensure(T0, T0 + 3 * 3_600_000);
  assert.equal(calls.length, 1);
  assert.match(calls[0], /fromDate=2026-03-10T10%3A00%3A00.000Z/);
  assert.match(calls[0], /inclBtw=false/);
  assert.equal(priceStore.marketPriceAt(T0 + 1_800_000), 0.1);
  assert.equal(priceStore.marketPriceAt(T0 + 3_600_000 + SLOT_MS), 0.2);
});

test('the store does not hammer the API for prices not published yet', async () => {
  const calls = installFakePriceService(apiBody(T0, [0.1]));
  await priceStore.ensure(T0, T0 + 48 * 3_600_000);
  await priceStore.ensure(T0, T0 + 48 * 3_600_000);
  assert.equal(calls.length, 1, 'paused between two requests');
  await priceStore.ensure(T0, T0 + 48 * 3_600_000, { force: true });
  assert.equal(calls.length, 2, 'unless forced');
});

test('a failing price service rejects with its status', async () => {
  installFakePriceService({}, { status: 503 });
  await assert.rejects(priceStore.fetchRange(T0, T0 + 3_600_000), /HTTP 503/);
});

test('currentPrice reads the slot of now and the next one', async () => {
  installFakePriceService(apiBody(T0, [0.1, 0.2]));
  await priceStore.fetchRange(T0, T0 + 7_200_000);
  const flat = normalizeConfig({ vat_percent: 0 });
  const current = currentPrice(flat, T0 + 50 * 60_000);
  assert.equal(current.price, 0.1);
  assert.equal(current.nextPrice, 0.2);
  assert.equal(current.validUntil, T0 + 3_600_000);
  assert.equal(currentPrice(flat, T0 - 3_600_000), null, 'unknown slot');
  assert.equal(currentPrice(flat, T0 + 105 * 60_000).nextPrice, null, 'next slot unknown');
});

test('every store keeps its own slots', () => {
  const store = createPriceStore();
  store.slots.set(0, 1);
  assert.notEqual(store, priceStore);
  store.prune(1);
  assert.equal(store.slots.size, 0);
});
