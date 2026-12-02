// -----------------------------------------------------------------------------
// Dashboard widget: the price of the dynamic contract at a glance.
//
// The manifest `widgets` field declares its identity; at runtime the content is
// DECLARATIVE (`value`, `status`, `button`...), rendered by the core with its
// own theme, dark mode and translations. Each entry of WIDGETS is keyed by the
// widget `key` and exposes `get` and, for its buttons, `action`.
// -----------------------------------------------------------------------------

import { createLogger, WIDGET_COLORS } from '@gladysassistant/integration-sdk';
import { dynamicTariff, FEATURE } from './devices/dynamicTariff.js';
import { cheapestWindow, currentPrice, formatTime, loadPrices, priceStore } from './prices.js';

const logger = createLogger({ name: 'widgets' });

// Widget key, as declared in the manifest `widgets` field.
export const PRICES_WIDGET = 'dynamic_prices';

const ACTIONS = { REFRESH: 'refresh' };

const LEVEL_STATUS = {
  low: {
    value: { en: 'Low', fr: 'Bas', de: 'Niedrig', es: 'Bajo' },
    color: WIDGET_COLORS.SUCCESS,
  },
  normal: {
    value: { en: 'Normal', fr: 'Normal', de: 'Normal', es: 'Normal' },
    color: WIDGET_COLORS.INFO,
  },
  high: {
    value: { en: 'High', fr: 'Élevé', de: 'Hoch', es: 'Alto' },
    color: WIDGET_COLORS.DANGER,
  },
};

const UNKNOWN = {
  value: { en: 'Unknown', fr: 'Inconnu', de: 'Unbekannt', es: 'Desconocido' },
  color: WIDGET_COLORS.NEUTRAL,
};

const formatPrice = (price) => `${price.toFixed(3)} EUR/kWh`;

export const WIDGETS = {
  [PRICES_WIDGET]: {
    async get(gladys, { config }) {
      logger.debug(`onWidgetGet <- ${PRICES_WIDGET}`);
      await loadPrices().catch((err) => logger.warn(`Prices not loaded: ${err.message}`));
      const now = Date.now();
      const current = currentPrice(config, now);
      const window = cheapestWindow(priceStore.consumerSlots(config, now), 2, now);
      const ids = gladys.externalIds('dynamic-tariff', 'nl-electricity');

      return {
        // The rows change every quarter of an hour: a short TTL is the net,
        // index.js nudges the widget when the config changes.
        ttl_seconds: 300,
        components: [
          // Device-bound tile: LIVE, follows the published states.
          {
            type: 'value',
            label: {
              en: 'Current price',
              fr: 'Prix actuel',
              de: 'Aktueller Preis',
              es: 'Precio actual',
            },
            icon: 'zap',
            device_feature: ids.feature(FEATURE.CURRENT),
          },
          {
            type: 'status',
            items: [
              {
                label: {
                  en: 'Price level',
                  fr: 'Niveau de prix',
                  de: 'Preisniveau',
                  es: 'Nivel de precio',
                },
                icon: 'activity',
                ...(current ? LEVEL_STATUS[current.level] : UNKNOWN),
              },
              {
                label: {
                  en: 'Next quarter-hour',
                  fr: 'Quart d’heure suivant',
                  de: 'Nächste Viertelstunde',
                  es: 'Próximo cuarto de hora',
                },
                icon: 'clock',
                value: current?.nextPrice != null ? formatPrice(current.nextPrice) : '-',
                color: WIDGET_COLORS.NEUTRAL,
              },
              {
                label: {
                  en: 'Cheapest 2 hours',
                  fr: 'Meilleures 2 heures',
                  de: 'Günstigste 2 Stunden',
                  es: 'Mejores 2 horas',
                },
                icon: 'calendar',
                value: window ? `${formatTime(window.start)} - ${formatTime(window.end)}` : '-',
                color: WIDGET_COLORS.NEUTRAL,
              },
            ],
          },
          // `params` are declared HERE and sent back as-is.
          {
            type: 'button',
            label: {
              en: 'Refresh prices',
              fr: 'Actualiser',
              de: 'Aktualisieren',
              es: 'Actualizar',
            },
            icon: 'refresh-cw',
            style: 'secondary',
            action: { key: ACTIONS.REFRESH },
          },
        ],
      };
    },

    // Resolve an optional toast (≤ 200 characters). The core then drops the
    // cached content and every open dashboard refetches it.
    async action(gladys, { actionKey, config }) {
      logger.info(`onWidgetAction <- ${PRICES_WIDGET}.${actionKey}`);
      if (actionKey === ACTIONS.REFRESH) {
        await loadPrices(Date.now(), { force: true });
        await dynamicTariff.onPoll(gladys, config).catch(() => {});
        return {
          en: 'Prices refreshed.',
          fr: 'Prix actualisés.',
          de: 'Preise aktualisiert.',
          es: 'Precios actualizados.',
        };
      }
      // Throwing acks the action as failed: the message reaches the user.
      throw new Error(`Unknown widget action: ${actionKey}`);
    },
  },
};

/** Ask the core to re-pull every widget NOW instead of waiting for the TTL. */
export function refreshWidgets(gladys) {
  for (const key of Object.keys(WIDGETS)) {
    gladys.requestWidgetRefresh(key);
  }
}
