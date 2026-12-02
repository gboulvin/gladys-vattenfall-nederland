// -----------------------------------------------------------------------------
// Integration configuration.
//
// The configuration is filled in by the user in Gladys, from the `config_schema`
// declared in `gladys-assistant-integration.json`. The SDK fetches it
// (`gladys.getConfig()`) and notifies every change (`gladys.onConfigUpdated()`).
//
// This module provides the defaults and normalizes the received object, so the
// rest of the code never has to deal with `undefined`.
// -----------------------------------------------------------------------------

// Defaults: they MUST stay consistent with the `default` values declared in the
// `config_schema` of the manifest.
export const DEFAULT_CONFIG = {
  // Supplier surcharge, EUR per kWh excluding VAT (negative: a discount).
  markup: 0,
  // Dutch VAT on electricity, in percent.
  vat_percent: 21,
  // Price levels, EUR per kWh including VAT: at or below `low_price` is "low",
  // at or above `high_price` is "high".
  low_price: 0.15,
  high_price: 0.3,
  // Seconds between two reads of the polled sensors. Gladys polls at most once
  // a minute: slower intervals are applied by skipping polls (see
  // createPoller in src/devices/index.js).
  poll_frequency: 300,
};

const toNumber = (value, fallback) => {
  const number = Number(value ?? fallback);
  return Number.isFinite(number) ? number : fallback;
};

/**
 * Merge the user config with the defaults.
 * @param {Record<string, unknown>} raw config returned by the SDK
 */
export function normalizeConfig(raw = {}) {
  const config = { ...DEFAULT_CONFIG, ...raw };
  // Force the types: config may arrive as strings from a form.
  for (const key of Object.keys(DEFAULT_CONFIG)) {
    config[key] = toNumber(raw[key], DEFAULT_CONFIG[key]);
  }
  return config;
}
