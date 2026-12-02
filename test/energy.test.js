import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { currentContractPrice, priceIntervals } from '../src/energy.js';
import { normalizeConfig } from '../src/config.js';
import { apiBody, installFakePriceService, T0 } from './helpers.js';

const config = normalizeConfig({ markup: 0.1, vat_percent: 50 });
const half = (offset) => new Date(T0 + offset * 1_800_000).toISOString();

test('each half-hour is priced at the market price, plus markup and VAT', async () => {
  installFakePriceService(apiBody(T0, [0.2, 0.4]));
  const costs = await priceIntervals(
    {
      intervals: [
        { starts_at: half(0), kwh: 2, max_power_kw: 4 },
        { starts_at: half(2), kwh: 1, max_power_kw: 2 },
      ],
    },
    config,
  );
  // (0.2 + 0.1) * 1.5 = 0.45 per kWh, then (0.4 + 0.1) * 1.5 = 0.75
  assert.equal(costs[0].starts_at, half(0));
  assert.ok(Math.abs(costs[0].cost - 0.9) < 1e-9);
  assert.ok(Math.abs(costs[1].cost - 0.75) < 1e-9);
  assert.ok(costs.every((c) => c.label.length <= 64));
});

test('a negative price counts as free, never as a negative cost', async () => {
  installFakePriceService(apiBody(T0, [-0.5]));
  const [cost] = await priceIntervals(
    { intervals: [{ starts_at: half(0), kwh: 3, max_power_kw: 6 }] },
    normalizeConfig({ vat_percent: 0 }),
  );
  assert.equal(cost.cost, 0);
});

test('an interval with no known price fails the request, never a silent zero', async () => {
  installFakePriceService(apiBody(T0, [0.2]));
  await assert.rejects(
    priceIntervals({ intervals: [{ starts_at: half(4), kwh: 1, max_power_kw: 2 }] }, config),
    /No market price known/,
  );
  assert.deepEqual(await priceIntervals({ intervals: [] }, config), []);
});

test('Gladys receives the costs through the SDK handlers', async () => {
  installFakePriceService(apiBody(T0, [0.2]));
  const gladys = createFakeGladys();
  gladys.onEnergyPrice((request) => priceIntervals(request, config));
  const ack = await gladys.fake.energyPrice({
    contract: {
      id: 'c1',
      template_key: 'vattenfall-dynamic',
      inputs: {},
      currency: 'EUR',
      timezone: 'Europe/Amsterdam',
      billing_period_start_day: 1,
    },
    billing_period: { starts_at: '2026-03-01', ends_at: '2026-03-31' },
    cumulative_before: { day: 0, month: 0, billing_period: 0 },
    intervals: [{ starts_at: half(0), kwh: 1, max_power_kw: 2 }],
  });
  assert.equal(ack.success, true);
  assert.equal(ack.data.costs.length, 1);
});

test('the current contract price carries the next change', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: T0 + 5 * 60_000 });
  installFakePriceService(apiBody(T0, [0.2, 0.4]));
  const current = await currentContractPrice(normalizeConfig({ vat_percent: 0 }));
  assert.equal(current.price, 0.2);
  assert.equal(current.next_price, 0.2);
  assert.equal(current.valid_until, new Date(T0 + 15 * 60_000).toISOString());
  assert.equal(current.label, 'Normal');
});

test('the current contract price is null while unknown', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: T0 + 20 * 3_600_000 });
  installFakePriceService(apiBody(T0, [0.2]));
  assert.deepEqual(await currentContractPrice(config), { price: null });
});
