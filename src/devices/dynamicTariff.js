// -----------------------------------------------------------------------------
// Device type: DYNAMIC TARIFF
// One virtual device carrying the price of the dynamic contract: what a kWh
// costs right now, in the next quarter of an hour, and on average today.
// It is fed by the Dutch market prices (src/prices.js); it also drives the
// `price_level_changed` scene trigger and feeds the `spot-nl` tariff calendar.
// -----------------------------------------------------------------------------

import {
  createLogger,
  DEVICE_FEATURE_CATEGORIES,
  DEVICE_FEATURE_TYPES,
  DEVICE_FEATURE_UNITS,
  DEVICE_POLL_FREQUENCIES,
} from '@gladysassistant/integration-sdk';
import { consumerPrice, currentPrice, loadPrices, priceStore, slotStart } from '../prices.js';

const DEVICE_TYPE = 'dynamic-tariff';
const logger = createLogger({ name: DEVICE_TYPE });

// The id of the tariff in the Netherlands: one per Gladys, never a label.
const PLATFORM_DEVICE_ID = 'nl-electricity';

// Feature keys, kept in one place so discovery and polling always agree.
export const FEATURE = { CURRENT: 'current-price', NEXT: 'next-price', AVERAGE: 'average-today' };

// Scene trigger key, as declared in the manifest. Keys are forever.
export const PRICE_LEVEL_TRIGGER = 'price_level_changed';

// Key of the tariff calendar declared in the manifest `energy_contracts`.
export const SPOT_CALENDAR = 'spot-nl';

const priceFeature = (ids, key, name) => ({
  name,
  external_id: ids.feature(key),
  category: DEVICE_FEATURE_CATEGORIES.CURRENCY,
  type: DEVICE_FEATURE_TYPES.CURRENCY.DECIMAL,
  unit: DEVICE_FEATURE_UNITS.EURO,
  min: -10,
  max: 10,
  read_only: true,
  has_feedback: false,
  keep_history: true,
});

// The level seen by the previous refresh: a trigger fires on a CHANGE only.
let lastLevel = null;
export function resetLevelMemory() {
  lastLevel = null;
}

// Intl formatters hold native memory the GC does not see: build it once and
// reuse it rather than creating one at every call.
const AMSTERDAM_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Amsterdam' });

/** Average consumer price of the Amsterdam day containing `now`, or `null`. */
function averageToday(config, now) {
  const day = AMSTERDAM_DAY;
  const today = day.format(now);
  const prices = [...priceStore.slots.entries()]
    .filter(([start]) => day.format(start) === today)
    .map(([, price]) => consumerPrice(price, config));
  return prices.length === 0 ? null : prices.reduce((a, b) => a + b, 0) / prices.length;
}

/** Publish the three price states. Resolves `false` while no price is known. */
export async function publishPriceStates(gladys, config, now = Date.now()) {
  const current = currentPrice(config, now);
  if (!current) return false;
  const ids = gladys.externalIds(DEVICE_TYPE, PLATFORM_DEVICE_ID);
  const states = [
    { device_feature_external_id: ids.feature(FEATURE.CURRENT), state: current.price },
  ];
  if (current.nextPrice !== null) {
    states.push({
      device_feature_external_id: ids.feature(FEATURE.NEXT),
      state: current.nextPrice,
    });
  }
  const average = averageToday(config, now);
  if (average !== null) {
    states.push({ device_feature_external_id: ids.feature(FEATURE.AVERAGE), state: average });
  }
  await gladys.publishStates(states);
  return true;
}

/**
 * Fire `price_level_changed` when the level differs from the previous
 * refresh. The very first observation only sets the baseline: a restart is
 * not a price change.
 */
export async function fireLevelChange(gladys, config, now = Date.now()) {
  const current = currentPrice(config, now);
  if (!current) return false;
  const previous = lastLevel;
  lastLevel = current.level;
  if (previous === null || previous === current.level) return false;
  await gladys.publishSceneEvent(PRICE_LEVEL_TRIGGER, {
    level: current.level,
    previous_level: previous,
    price: Number(current.price.toFixed(5)),
    next_price: current.nextPrice === null ? null : Number(current.nextPrice.toFixed(5)),
  });
  return true;
}

/**
 * Feed the `spot-nl` calendar with the market price of every known slot, as
 * the price service publishes it (per kWh, VAT excluded, no markup): any
 * contract template reading that calendar adds its own terms. Only the window
 * the core accepts is sent (7 days ahead at most, 2,000 entries per call).
 */
export async function publishSpotCalendar(gladys, now = Date.now()) {
  const entries = [...priceStore.slots.entries()]
    .filter(
      ([start]) => start >= slotStart(now - 24 * 3600_000) && start <= now + 7 * 24 * 3600_000,
    )
    .sort((a, b) => a[0] - b[0])
    .map(([start, price]) => ({ starts_at: new Date(start).toISOString(), price }));
  if (entries.length === 0) return 0;
  await gladys.publishEnergyCalendar(SPOT_CALENDAR, entries.slice(-2000));
  return entries.length;
}

/**
 * One full refresh: prices, calendar, states, trigger. Each step after the
 * fetch is independent: the device may not be created yet (the states then
 * answer 404), which must not stop the calendar nor the trigger.
 */
export async function syncTariff(gladys, config, options) {
  await loadPrices(Date.now(), options);
  for (const [step, run] of [
    ['calendar', () => publishSpotCalendar(gladys)],
    ['states', () => publishPriceStates(gladys, config)],
    ['trigger', () => fireLevelChange(gladys, config)],
  ]) {
    try {
      await run();
    } catch (err) {
      logger.warn(`The ${step} publication failed: ${err.message}`);
    }
  }
}

export const dynamicTariff = {
  key: DEVICE_TYPE,

  // Scene triggers this device fires (checked against the manifest by the tests).
  sceneTriggers: [PRICE_LEVEL_TRIGGER],

  deviceExternalId(gladys) {
    return gladys.externalIds(DEVICE_TYPE, PLATFORM_DEVICE_ID).device;
  },

  buildDevice(gladys) {
    const ids = gladys.externalIds(DEVICE_TYPE, PLATFORM_DEVICE_ID);
    return {
      name: 'Vattenfall dynamic tariff',
      external_id: ids.device,
      // Polled once a minute at most; the user's own interval is applied by
      // the poll dispatcher (createPoller in ./index.js).
      should_poll: true,
      poll_frequency: DEVICE_POLL_FREQUENCIES.EVERY_MINUTES,
      features: [
        priceFeature(ids, FEATURE.CURRENT, 'Current price (EUR/kWh)'),
        priceFeature(ids, FEATURE.NEXT, 'Next quarter-hour price (EUR/kWh)'),
        priceFeature(ids, FEATURE.AVERAGE, "Today's average price (EUR/kWh)"),
      ],
    };
  },

  // Manifest actions owned by this device type (the `actions` field).
  actions: {
    async test_prices(gladys, { config }) {
      logger.info('Action test_prices -> live request to the price service');
      await loadPrices(Date.now(), { force: true });
      const current = currentPrice(config);
      if (!current) {
        throw new Error('The price service answered, but without a price for now.');
      }
      const price = current.price.toFixed(3);
      return {
        en: `Price service OK: ${price} EUR/kWh right now.`,
        fr: `Service de prix OK : ${price} EUR/kWh actuellement.`,
        de: `Preisdienst OK: derzeit ${price} EUR/kWh.`,
        es: `Servicio de precios OK: ${price} EUR/kWh ahora mismo.`,
      };
    },
  },

  async onPoll(gladys, config) {
    await loadPrices();
    await publishPriceStates(gladys, config);
  },

  // Real-time loop: refreshes the calendar and fires the trigger even when the
  // device is not created. Returns the cleanup function.
  startPush(gladys, config) {
    const run = () => syncTariff(gladys, config).catch((e) => logger.error('Sync failed', e));
    run();
    const interval = setInterval(run, Math.max(config.poll_frequency, 60) * 1000);
    return () => clearInterval(interval);
  },
};
