import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dynamicTariff, PRICE_LEVEL_TRIGGER } from '../src/devices/dynamicTariff.js';
import { SCENE_ACTIONS } from '../src/scenes.js';
import { normalizeConfig } from '../src/config.js';
import { apiBody, createGladys, installFakePriceService, T0 } from './helpers.js';

const manifest = JSON.parse(
  await readFile(new URL('../gladys-assistant-integration.json', import.meta.url), 'utf8'),
);
const config = normalizeConfig({ vat_percent: 0 });

const declarationOf = (list, key) => manifest[list].find((entry) => entry.key === key);
const keysOf = (list) => (list ?? []).map((entry) => entry.key);

function setup(t) {
  t.mock.timers.enable({ apis: ['Date'], now: T0 });
  return installFakePriceService(apiBody(T0, [0.4, 0.4, 0.1, 0.1, 0.4, 0.4]));
}

function assertDeclaredOutputs(key, outputs) {
  const declared = keysOf(declarationOf('scene_actions', key).outputs);
  for (const output of Object.keys(outputs)) {
    assert.ok(declared.includes(output), `output "${output}" is not declared, the core drops it`);
  }
}

test('refresh_prices reloads the prices and returns the declared outputs', async (t) => {
  const calls = setup(t);
  const gladys = createGladys();
  const outputs = await SCENE_ACTIONS.refresh_prices(gladys, { fields: {}, config });
  assert.equal(calls.length, 1);
  assert.deepEqual(outputs, { current_price: 0.4, level: 'high' });
  assertDeclaredOutputs('refresh_prices', outputs);
  assert.equal(gladys.fake.states.length > 0, true, 'the sensors are updated too');
});

test('refresh_prices answers even when the sensors cannot be updated', async (t) => {
  setup(t);
  const gladys = createGladys();
  t.mock.method(gladys, 'publishStates', async () => {
    throw new Error('404');
  });
  const outputs = await SCENE_ACTIONS.refresh_prices(gladys, { fields: {}, config });
  assert.equal(outputs.level, 'high');
});

test('find_cheapest_window returns the cheapest hours with the declared outputs', async (t) => {
  setup(t);
  const outputs = await SCENE_ACTIONS.find_cheapest_window(createGladys(), {
    fields: { hours: 2 },
    config,
  });
  assert.deepEqual(outputs, {
    found: true,
    start_time: '13:00',
    end_time: '15:00',
    starts_in_minutes: 120,
    average_price: 0.1,
  });
  assertDeclaredOutputs('find_cheapest_window', outputs);
});

test('find_cheapest_window reports found: false when the prices are too short', async (t) => {
  setup(t);
  const outputs = await SCENE_ACTIONS.find_cheapest_window(createGladys(), {
    fields: { hours: 12 },
    config,
  });
  assert.deepEqual(outputs, { found: false });
});

test('find_cheapest_window refuses a duration out of range', async (t) => {
  setup(t);
  await assert.rejects(
    SCENE_ACTIONS.find_cheapest_window(createGladys(), { fields: { hours: 99 }, config }),
    /hours must be between/,
  );
});

test('the price_level_changed data only carries keys the trigger declares', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: T0 });
  installFakePriceService(apiBody(T0, [0.1, 0.9]));
  const gladys = createGladys();
  const { syncTariff, resetLevelMemory } = await import('../src/devices/dynamicTariff.js');
  resetLevelMemory();
  await syncTariff(gladys, config);
  t.mock.timers.tick(3_600_000);
  await syncTariff(gladys, config);
  const [{ data }] = gladys.fake.sceneEvents;
  const trigger = declarationOf('scene_triggers', PRICE_LEVEL_TRIGGER);
  const declared = [...keysOf(trigger.fields), ...keysOf(trigger.variables)];
  for (const [key, value] of Object.entries(data)) {
    assert.ok(declared.includes(key), `data.${key} is not declared, the core drops it`);
    assert.ok(value === null || typeof value !== 'object');
  }
  const levels = trigger.fields.find((f) => f.key === 'level').options.map((o) => o.value);
  assert.ok(levels.includes(data.level) && levels.includes(data.previous_level));
  assert.equal(dynamicTariff.sceneTriggers[0], PRICE_LEVEL_TRIGGER);
});
