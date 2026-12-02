// -----------------------------------------------------------------------------
// Scene actions: operations a scene author places in a scene.
//
// Each one is declared in the manifest `scene_actions` field (key, label,
// `fields`, scalar `outputs`) and handled here, keyed by that same `key`;
// index.js registers every entry with `gladys.onSceneAction(key, ...)`.
//
// The scene TRIGGER `price_level_changed` is fired by src/devices/dynamicTariff.js.
//
// Rules: `fields` arrive RESOLVED (variables substituted, defaults applied);
// resolve an object of the declared `outputs` (scalars only); throwing fails
// THIS action only; an action is never a condition, the scene author gates on
// the outputs; never fire a scene event as a consequence of an action.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { cheapestWindow, currentPrice, formatTime, loadPrices, priceStore } from './prices.js';
import { publishPriceStates } from './devices/dynamicTariff.js';

const logger = createLogger({ name: 'scenes' });

export const SCENE_ACTIONS = {
  // Reload the prices now and republish the states.
  async refresh_prices(gladys, { config }) {
    logger.info('Scene action refresh_prices');
    await loadPrices(Date.now(), { force: true });
    await publishPriceStates(gladys, config).catch((err) =>
      // The device may not be created: the outputs still answer the scene.
      logger.warn(`States not published: ${err.message}`),
    );
    const current = currentPrice(config);
    return { current_price: current?.price ?? null, level: current?.level ?? 'unknown' };
  },

  // Find the cheapest run of consecutive hours in the prices known today and
  // tomorrow, to start a dishwasher or a car charge.
  async find_cheapest_window(gladys, { fields, config }) {
    logger.info(`Scene action find_cheapest_window <- ${fields.hours} h`);
    const hours = Number(fields.hours);
    if (!Number.isFinite(hours) || hours < 0.25 || hours > 12) {
      throw new Error('hours must be between 0.25 and 12');
    }
    await loadPrices();
    const now = Date.now();
    const window = cheapestWindow(priceStore.consumerSlots(config, now), hours, now);
    if (!window) {
      return { found: false };
    }
    return {
      found: true,
      start_time: formatTime(window.start),
      end_time: formatTime(window.end),
      starts_in_minutes: Math.max(0, Math.round((window.start - now) / 60_000)),
      average_price: Number(window.average.toFixed(5)),
    };
  },
};
