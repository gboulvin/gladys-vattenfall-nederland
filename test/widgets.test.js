import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { buildDiscoveredDevices } from '../src/devices/index.js';
import { PRICES_WIDGET, WIDGETS, refreshWidgets } from '../src/widgets.js';
import { normalizeConfig } from '../src/config.js';
import { apiBody, installFakePriceService, T0 } from './helpers.js';

const gladys = createFakeGladys();
const config = normalizeConfig({ vat_percent: 0 });
const widget = WIDGETS[PRICES_WIDGET];

const getContent = () =>
  widget.get(gladys, { settings: {}, language: 'en', units: 'metric', config });

function setup(t, body = apiBody(T0, [0.1, 0.1, 0.5, 0.5, 0.1])) {
  t.mock.timers.enable({ apis: ['Date'], now: T0 });
  return installFakePriceService(body);
}

const statusItems = (content) => content.components.find((c) => c.type === 'status').items;

test('the dynamic_prices content is rendered exactly as sent', async (t) => {
  setup(t);
  assert.deepEqual(validateWidgetContent(await getContent()), []);
});

test('the status rows show the level and the cheapest hours', async (t) => {
  setup(t);
  const [level, next, cheapest] = statusItems(await getContent());
  assert.equal(level.value.en, 'Low');
  assert.equal(level.color, 'success');
  assert.equal(next.value, '0.100 EUR/kWh');
  assert.match(cheapest.value, /^\d\d:\d\d - \d\d:\d\d$/);
});

test('the widget stays valid while the price service is down', async (t) => {
  setup(t, {});
  const content = await getContent();
  assert.deepEqual(validateWidgetContent(content), []);
  assert.equal(statusItems(content)[0].value.en, 'Unknown');
});

test('the live tile references a feature the integration publishes', async (t) => {
  setup(t);
  const featureIds = new Set(
    buildDiscoveredDevices(gladys, config).flatMap((d) => d.features.map((f) => f.external_id)),
  );
  const tiles = (await getContent()).components.filter((c) => c.device_feature);
  assert.ok(tiles.length > 0);
  for (const tile of tiles) assert.ok(featureIds.has(tile.device_feature));
});

test('every button action of the content is handled and answers a short toast', async (t) => {
  const calls = setup(t);
  const buttons = (await getContent()).components.filter((c) => c.type === 'button' && c.action);
  assert.ok(buttons.length > 0);
  for (const { action } of buttons) {
    const message = await widget.action(gladys, {
      actionKey: action.key,
      params: action.params ?? {},
      settings: {},
      config,
    });
    for (const lang of ['en', 'fr', 'de', 'es']) {
      assert.ok(message[lang] && message[lang].length <= 200);
    }
  }
  assert.ok(calls.length >= 1, 'the refresh button reloads the prices');
});

test('an unknown widget action fails, so the user sees the error', async () => {
  await assert.rejects(
    widget.action(gladys, { actionKey: 'unknown', params: {}, settings: {}, config }),
    /Unknown widget action/,
  );
});

test('refreshWidgets nudges every widget', () => {
  const fresh = createFakeGladys();
  refreshWidgets(fresh);
  assert.deepEqual(fresh.fake.widgetRefreshes, Object.keys(WIDGETS));
});
