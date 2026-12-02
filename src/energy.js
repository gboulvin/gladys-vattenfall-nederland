// -----------------------------------------------------------------------------
// Energy contract: the "delegated" template `vattenfall-dynamic` declared in
// the manifest `energy_contracts`.
//
// The consumption is measured by the meter the user already has in Gladys (a
// P1 reader, a smart plug...). The core sends the half-hours consumed, and
// this module prices each of them at the market price of that moment, plus
// the markup and the VAT of the configuration.
//
// Pricing is deterministic and never silent: an interval whose price is
// unknown fails the whole request (the core retries later), it is never
// priced at zero.
// -----------------------------------------------------------------------------

import { consumerPrice, currentPrice, priceLevel, priceStore, SLOT_MS } from './prices.js';

const HALF_HOUR_MS = 2 * SLOT_MS;
const LEVEL_LABELS = { low: 'Low', normal: 'Normal', high: 'High' };

/**
 * `onEnergyPrice` handler: one cost per requested half-hour.
 * @param {import('@gladysassistant/integration-sdk').EnergyPriceRequest} request
 */
export async function priceIntervals({ intervals }, config) {
  if (intervals.length === 0) return [];
  const starts = intervals.map((interval) => Date.parse(interval.starts_at));
  await priceStore.ensure(Math.min(...starts), Math.max(...starts) + HALF_HOUR_MS);
  return intervals.map((interval, index) => {
    const start = starts[index];
    const halves = [priceStore.marketPriceAt(start), priceStore.marketPriceAt(start + SLOT_MS)];
    if (halves.some((price) => price === undefined)) {
      throw new Error(`No market price known for ${interval.starts_at}`);
    }
    const price = consumerPrice((halves[0] + halves[1]) / 2, config);
    // The core refuses a negative cost: a paid-to-consume hour counts as free.
    const cost = Math.max(0, interval.kwh * price);
    return {
      starts_at: interval.starts_at,
      cost,
      label: LEVEL_LABELS[priceLevel(price, config)],
    };
  });
}

/** `onEnergyCurrent` handler: the price now and the next change. */
export async function currentContractPrice(config) {
  await priceStore.ensure(Date.now(), Date.now() + HALF_HOUR_MS);
  const current = currentPrice(config);
  if (!current) return { price: null };
  return {
    price: current.price,
    valid_until: new Date(current.validUntil).toISOString(),
    next_price: current.nextPrice,
    label: LEVEL_LABELS[current.level],
  };
}
