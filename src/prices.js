// -----------------------------------------------------------------------------
// Dutch dynamic electricity prices.
//
// Source: the public EnergyZero price API (no account, no key), hourly prices
// per kWh. The Dutch day-ahead market works by 15 minutes since 2025, and so do
// the Gladys tariff calendars: every hourly reading is expanded to four slots.
//
// This module holds the price store (fetch + cache) and the pure helpers that
// turn a market price into the price the user pays, a level, or a cheap
// window. Nothing here talks to Gladys, so it is tested without a network.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';

const logger = createLogger({ name: 'prices' });

export const API_URL = 'https://api.energyzero.nl/v1/energyprices';
export const SLOT_MS = 15 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
// Do not hit the API again for a range it already answered less than this ago.
const REFETCH_AFTER_MS = 10 * 60 * 1000;
const FETCH_TIMEOUT_MS = 10_000;

export const LEVELS = { LOW: 'low', NORMAL: 'normal', HIGH: 'high' };

/** Start of the 15-minute slot containing `ms`. */
export const slotStart = (ms) => Math.floor(ms / SLOT_MS) * SLOT_MS;

/**
 * Price the user pays per kWh: (market price + supplier markup) with VAT.
 * `markup` is in EUR/kWh excluding VAT, `vat_percent` a percentage.
 */
export function consumerPrice(marketPrice, config) {
  return (marketPrice + config.markup) * (1 + config.vat_percent / 100);
}

/** low / normal / high, from the two thresholds of the config (EUR/kWh with VAT). */
export function priceLevel(price, config) {
  if (price <= config.low_price) return LEVELS.LOW;
  if (price >= config.high_price) return LEVELS.HIGH;
  return LEVELS.NORMAL;
}

/**
 * Turn the API answer into 15-minute market slots `[[startMs, price], ...]`.
 * Each reading lasts until the next one (one hour for the last).
 */
export function parseApiPrices(body) {
  const readings = (body?.Prices ?? [])
    .map((entry) => [Date.parse(entry.readingDate), Number(entry.price)])
    .filter(([time, price]) => Number.isFinite(time) && Number.isFinite(price))
    .sort((a, b) => a[0] - b[0]);
  const slots = [];
  readings.forEach(([time, price], index) => {
    const end = index + 1 < readings.length ? readings[index + 1][0] : time + HOUR_MS;
    for (let start = time; start < end; start += SLOT_MS) {
      slots.push([start, price]);
    }
  });
  return slots;
}

/**
 * Cheapest run of `hours` consecutive hours starting at `fromMs` or later,
 * among the slots `[[startMs, consumerPrice], ...]` (sorted). Resolves `null`
 * when the known prices do not cover that long a run.
 */
export function cheapestWindow(slots, hours, fromMs) {
  const length = Math.round(hours * 4);
  const usable = slots.filter(([start]) => start >= slotStart(fromMs));
  let best = null;
  for (let i = 0; i + length <= usable.length; i += 1) {
    const run = usable.slice(i, i + length);
    // A gap in the prices breaks the run.
    if (run[length - 1][0] - run[0][0] !== (length - 1) * SLOT_MS) continue;
    const average = run.reduce((sum, [, price]) => sum + price, 0) / length;
    if (best === null || average < best.average) {
      best = { start: run[0][0], end: run[length - 1][0] + SLOT_MS, average };
    }
  }
  return best;
}

// Intl formatters hold native memory the GC does not see: build it once and
// reuse it rather than creating one at every call.
const AMSTERDAM_TIME = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Amsterdam',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** `HH:MM` on the Amsterdam clock, what the user reads on a Dutch bill. */
export function formatTime(ms) {
  return AMSTERDAM_TIME.format(new Date(ms));
}

/** Price store: the market slots already known, fetched on demand. */
export function createPriceStore({ fetchImpl = (...args) => globalThis.fetch(...args) } = {}) {
  const slots = new Map();
  let lastFetch = 0;
  return {
    fetchImpl,
    slots,

    async fetchRange(fromMs, toMs) {
      const from = Math.floor(fromMs / HOUR_MS) * HOUR_MS;
      const url = new URL(API_URL);
      url.searchParams.set('fromDate', new Date(from).toISOString());
      url.searchParams.set('tillDate', new Date(toMs).toISOString());
      url.searchParams.set('interval', '4'); // hourly
      url.searchParams.set('usageType', '1'); // electricity
      url.searchParams.set('inclBtw', 'false'); // VAT is applied by consumerPrice
      logger.debug(`GET ${url.pathname}?fromDate=${url.searchParams.get('fromDate')}`);
      const response = await this.fetchImpl(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
      if (!response.ok) {
        throw new Error(`Price service answered HTTP ${response.status}`);
      }
      const parsed = parseApiPrices(await response.json());
      for (const [start, price] of parsed) slots.set(start, price);
      lastFetch = Date.now();
      return parsed;
    },

    /**
     * Make sure the slots of `[fromMs, toMs)` are known. Prices not published
     * yet (tomorrow's, before the afternoon) stay missing: `force` bypasses
     * the 10-minute pause between two requests for such a range.
     */
    async ensure(fromMs, toMs, { force = false } = {}) {
      let missing = false;
      for (let t = slotStart(fromMs); t < toMs; t += SLOT_MS) {
        if (!slots.has(t)) {
          missing = true;
          break;
        }
      }
      if (missing && (force || Date.now() - lastFetch >= REFETCH_AFTER_MS)) {
        await this.fetchRange(fromMs, toMs);
      }
    },

    /** Market price of the slot containing `ms`, or `undefined`. */
    marketPriceAt(ms) {
      return slots.get(slotStart(ms));
    },

    /** Slots from `fromMs` on, as `[[startMs, consumerPrice], ...]`, sorted. */
    consumerSlots(config, fromMs = 0) {
      return [...slots.entries()]
        .filter(([start]) => start >= fromMs)
        .sort((a, b) => a[0] - b[0])
        .map(([start, price]) => [start, consumerPrice(price, config)]);
    },

    /** Forget every slot and the pause between two requests (tests). */
    reset() {
      slots.clear();
      lastFetch = 0;
    },

    /** Forget the slots older than `beforeMs` (the store must not grow forever). */
    prune(beforeMs) {
      for (const start of slots.keys()) {
        if (start < beforeMs) slots.delete(start);
      }
    },
  };
}

// The store shared by the device, the scenes, the widget and the contract.
export const priceStore = createPriceStore();

/**
 * Current and next consumer price from the store.
 * `{ price, level, validUntil, nextPrice }`, `null` while the slot is unknown.
 */
export function currentPrice(config, now = Date.now()) {
  const market = priceStore.marketPriceAt(now);
  if (market === undefined) return null;
  const price = consumerPrice(market, config);
  const nextStart = slotStart(now) + SLOT_MS;
  const nextMarket = priceStore.marketPriceAt(nextStart);
  return {
    price,
    level: priceLevel(price, config),
    validUntil: nextStart,
    nextPrice: nextMarket === undefined ? null : consumerPrice(nextMarket, config),
  };
}

/**
 * Load what the integration shows: from the start of the current hour to the
 * end of tomorrow. Resolves nothing; read the store afterwards.
 */
export async function loadPrices(now = Date.now(), options) {
  priceStore.prune(now - 3 * 24 * HOUR_MS);
  await priceStore.ensure(now - HOUR_MS, now + 48 * HOUR_MS, options);
}
