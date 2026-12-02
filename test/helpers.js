// Shared fixtures: a fake price service, so no test touches the network.

import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { SPOT_CALENDAR } from '../src/devices/dynamicTariff.js';
import { priceStore } from '../src/prices.js';

// 2026-03-10 is outside the daylight-saving change: Amsterdam is UTC+1.
export const T0 = Date.parse('2026-03-10T10:00:00Z');
const HOUR = 3_600_000;

/**
 * Build the API body for `count` hourly readings from `fromMs`, with the given
 * prices (cycled).
 */
export function apiBody(fromMs, prices) {
  return {
    Prices: prices.map((price, i) => ({
      readingDate: new Date(fromMs + i * HOUR).toISOString(),
      price,
    })),
  };
}

/** Replace the shared store's network call and empty it. Returns the call log. */
export function installFakePriceService(body, { status = 200 } = {}) {
  const calls = [];
  priceStore.reset();
  priceStore.fetchImpl = async (url) => {
    calls.push(String(url));
    return { ok: status === 200, status, json: async () => body };
  };
  return calls;
}

/** A fake Gladys that declares the `spot-nl` calendar, like the manifest does. */
export function createGladys() {
  return createFakeGladys({ energyCalendars: { [SPOT_CALENDAR]: [] } });
}
