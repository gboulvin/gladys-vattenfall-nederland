import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeConfig, DEFAULT_CONFIG } from '../src/config.js';

test('normalizeConfig returns the defaults when called with no argument', () => {
  assert.deepEqual(normalizeConfig(), DEFAULT_CONFIG);
});

test('normalizeConfig keeps user values over the defaults', () => {
  const config = normalizeConfig({ markup: 0.018, vat_percent: 9 });
  assert.equal(config.markup, 0.018);
  assert.equal(config.vat_percent, 9);
  assert.equal(config.high_price, DEFAULT_CONFIG.high_price);
});

test('normalizeConfig coerces numeric strings coming from a form', () => {
  const config = normalizeConfig({ markup: '0.02', poll_frequency: '600' });
  assert.equal(config.markup, 0.02);
  assert.equal(config.poll_frequency, 600);
  assert.equal(typeof config.poll_frequency, 'number');
});

test('normalizeConfig falls back to the default for an unusable value', () => {
  const config = normalizeConfig({ markup: 'abc', vat_percent: null });
  assert.equal(config.markup, DEFAULT_CONFIG.markup);
  assert.equal(config.vat_percent, DEFAULT_CONFIG.vat_percent);
});
