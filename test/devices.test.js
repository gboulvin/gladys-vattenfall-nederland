import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEVICE_POLL_FREQUENCIES } from '@gladysassistant/integration-sdk';
import {
  DEVICE_BLUEPRINTS,
  buildDiscoveredDevices,
  createPoller,
  findBlueprintByDevice,
} from '../src/devices/index.js';
import {
  dynamicTariff,
  FEATURE,
  PRICE_LEVEL_TRIGGER,
  publishSpotCalendar,
  resetLevelMemory,
  SPOT_CALENDAR,
  syncTariff,
} from '../src/devices/dynamicTariff.js';
import { normalizeConfig } from '../src/config.js';
import { apiBody, createGladys, installFakePriceService, T0 } from './helpers.js';

const config = normalizeConfig({ vat_percent: 0 });

// Mock the clock at T0 and serve prices: 0.10 for the first two hours,
// 0.50 for the next two.
function setup(t, prices = [0.1, 0.1, 0.5, 0.5]) {
  t.mock.timers.enable({ apis: ['Date'], now: T0 });
  resetLevelMemory();
  return installFakePriceService(apiBody(T0 - 3_600_000, [0.1, ...prices]));
}

test('every blueprint exposes the required shape', () => {
  for (const bp of DEVICE_BLUEPRINTS) {
    assert.equal(typeof bp.key, 'string');
    assert.equal(typeof bp.deviceExternalId, 'function');
    assert.equal(typeof bp.buildDevice, 'function');
  }
});

test('Gladys accepts the discovery payload', async () => {
  const fresh = createGladys();
  await fresh.publishDiscoveredDevices(buildDiscoveredDevices(fresh, config));
  assert.equal(fresh.fake.discoveredDevices.length, DEVICE_BLUEPRINTS.length);
});

test('every feature carries the columns Gladys needs to create it', () => {
  const gladys = createGladys();
  for (const device of buildDiscoveredDevices(gladys, config)) {
    assert.ok(device.features.length > 0);
    for (const feature of device.features) {
      const where = `${device.name} / ${feature.name}`;
      assert.ok(typeof feature.name === 'string' && feature.name.length > 0, `${where}: name`);
      assert.ok(Number.isFinite(feature.min) && Number.isFinite(feature.max), `${where}: range`);
      assert.ok(feature.min <= feature.max, `${where}: min <= max`);
      assert.equal(typeof feature.read_only, 'boolean', `${where}: read_only`);
      assert.equal(typeof feature.has_feedback, 'boolean', `${where}: has_feedback`);
    }
  }
});

test('the polled device declares a valid poll frequency', () => {
  const gladys = createGladys();
  const device = dynamicTariff.buildDevice(gladys, config);
  assert.ok(Object.values(DEVICE_POLL_FREQUENCIES).includes(device.poll_frequency));
  assert.equal(device.should_poll, true);
});

test('external ids are unique and route back to their blueprint', () => {
  const gladys = createGladys();
  const ids = buildDiscoveredDevices(gladys, config).map((d) => d.external_id);
  assert.equal(new Set(ids).size, ids.length);
  for (const bp of DEVICE_BLUEPRINTS) {
    const external_id = bp.deviceExternalId(gladys);
    assert.equal(findBlueprintByDevice(gladys, { external_id }), bp);
  }
  assert.equal(findBlueprintByDevice(gladys, { external_id: 'nope' }), undefined);
});

test('the poller reads at the refresh interval of the config', async (t) => {
  setup(t);
  const gladys = createGladys();
  const pollDevice = createPoller();
  const device = { external_id: dynamicTariff.deviceExternalId(gladys) };
  const everyFiveMinutes = normalizeConfig({ poll_frequency: 300 });
  assert.equal(await pollDevice(gladys, device, everyFiveMinutes), true);
  for (let minute = 1; minute < 5; minute += 1) {
    t.mock.timers.tick(DEVICE_POLL_FREQUENCIES.EVERY_MINUTES);
    assert.equal(await pollDevice(gladys, device, everyFiveMinutes), false);
  }
  t.mock.timers.tick(DEVICE_POLL_FREQUENCIES.EVERY_MINUTES - 50);
  assert.equal(await pollDevice(gladys, device, everyFiveMinutes), true);
  assert.equal(await pollDevice(gladys, { external_id: 'nope' }, everyFiveMinutes), false);
});

test('onPoll publishes the current, next and average prices', async (t) => {
  setup(t);
  const gladys = createGladys();
  await dynamicTariff.onPoll(gladys, config);
  const id = (key) => gladys.externalIds('dynamic-tariff', 'nl-electricity').feature(key);
  assert.equal(gladys.fake.lastState(id(FEATURE.CURRENT)), 0.1);
  assert.equal(gladys.fake.lastState(id(FEATURE.NEXT)), 0.1);
  assert.ok(Number.isFinite(gladys.fake.lastState(id(FEATURE.AVERAGE))));
});

test('onPoll publishes nothing, and says so, when the service is down', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: T0 });
  installFakePriceService({}, { status: 503 });
  await assert.rejects(dynamicTariff.onPoll(createGladys(), config), /HTTP 503/);
});

test('the spot calendar receives the market prices, VAT and markup excluded', async (t) => {
  setup(t);
  const gladys = createGladys();
  await syncTariff(gladys, normalizeConfig({ markup: 0.5, vat_percent: 21 }));
  const entries = gladys.fake.energyCalendars[SPOT_CALENDAR];
  assert.ok(entries.length > 0);
  assert.equal(entries.find((e) => Date.parse(e.starts_at) === T0).value, 0.1);
  assert.equal(await publishSpotCalendar(createGladys(), T0 + 400 * 24 * 3_600_000), 0);
});

test('price_level_changed fires on a level change only, never on the first read', async (t) => {
  setup(t);
  const gladys = createGladys();
  const lowAndHigh = normalizeConfig({ vat_percent: 0, low_price: 0.2, high_price: 0.4 });
  await syncTariff(gladys, lowAndHigh);
  assert.equal(gladys.fake.sceneEvents.length, 0, 'the first read is a baseline');
  t.mock.timers.tick(10 * 60_000);
  await syncTariff(gladys, lowAndHigh);
  assert.equal(gladys.fake.sceneEvents.length, 0, 'same level, no event');

  t.mock.timers.tick(2 * 3_600_000);
  await syncTariff(gladys, lowAndHigh);
  assert.equal(gladys.fake.sceneEvents.length, 1);
  const [{ key, data }] = gladys.fake.sceneEvents;
  assert.equal(key, PRICE_LEVEL_TRIGGER);
  assert.equal(data.level, 'high');
  assert.equal(data.previous_level, 'low');
  assert.equal(data.price, 0.5);
});

test('a failing publication does not stop the other steps', async (t) => {
  setup(t);
  const gladys = createGladys();
  t.mock.method(gladys, 'publishStates', async () => {
    throw new Error('404 device not created');
  });
  await syncTariff(gladys, config);
  assert.ok(gladys.fake.energyCalendars[SPOT_CALENDAR].length > 0);
});

test('the test_prices action reports the live price, or fails loudly', async (t) => {
  setup(t);
  const message = await dynamicTariff.actions.test_prices(createGladys(), { config });
  assert.match(message.en, /0\.100 EUR\/kWh/);
  for (const lang of ['en', 'fr', 'de', 'es']) assert.ok(message[lang]);

  installFakePriceService(apiBody(T0 + 10 * 3_600_000, [0.1]));
  await assert.rejects(
    dynamicTariff.actions.test_prices(createGladys(), { config }),
    /without a price/,
  );
});
