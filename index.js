// -----------------------------------------------------------------------------
// Entry point of the Gladys external integration "Vattenfall Nederland".
//
// This file is SDK wiring only: it registers the handlers BEFORE connect() and
// holds no business logic (see src/). The Gladys supervisor injects
// GLADYS_HOST_API_URL, GLADYS_INTEGRATION_TOKEN and GLADYS_INTEGRATION_SELECTOR,
// which the SDK reads by itself.
// -----------------------------------------------------------------------------

import { GladysIntegration, logger } from '@gladysassistant/integration-sdk';
import { normalizeConfig } from './src/config.js';
import { DEVICE_BLUEPRINTS, buildDiscoveredDevices, createPoller } from './src/devices/index.js';
import { currentContractPrice, priceIntervals } from './src/energy.js';
import { SCENE_ACTIONS } from './src/scenes.js';
import { WIDGETS, refreshWidgets } from './src/widgets.js';

const gladys = new GladysIntegration();

// Current configuration (hot-reloaded via onConfigUpdated).
let config = normalizeConfig();

// Cleanup functions of the background loops (the price refresh).
let pushCleanups = [];

// --- Discovery: Gladys asks for the list of devices --------------------------
gladys.onScanRequest(async () => {
  logger.info('onScanRequest -> publishing discovered devices');
  await gladys.publishDiscoveredDevices(buildDiscoveredDevices(gladys, config));
});

// --- Polling: Gladys asks to refresh a device --------------------------------
// The poller applies the refresh interval the user chose in the config.
const pollDevice = createPoller();
gladys.onPoll(async (device) => {
  if (!(await pollDevice(gladys, device, config))) {
    logger.debug(`onPoll skipped (not due) for ${device.external_id}`);
  }
});

// --- Manifest actions: buttons in the Configuration screen -------------------
for (const blueprint of DEVICE_BLUEPRINTS) {
  for (const [actionKey, handler] of Object.entries(blueprint.actions ?? {})) {
    gladys.onAction(actionKey, () => handler(gladys, { config }));
  }
}

// --- Scene actions (the triggers are fired by the device, see src/devices) ---
for (const [actionKey, handler] of Object.entries(SCENE_ACTIONS)) {
  gladys.onSceneAction(actionKey, (fields) => handler(gladys, { fields, config }));
}

// --- Dashboard widgets -------------------------------------------------------
for (const [widgetKey, widget] of Object.entries(WIDGETS)) {
  gladys.onWidgetGet(widgetKey, (request) => widget.get(gladys, { ...request, config }));
  if (typeof widget.action === 'function') {
    gladys.onWidgetAction(widgetKey, (actionKey, params, { settings }) =>
      widget.action(gladys, { actionKey, params, settings, config }),
    );
  }
}

// --- Energy contract: delegated pricing of the `vattenfall-dynamic` template --
gladys.onEnergyPrice((request) => priceIntervals(request, config));
gladys.onEnergyCurrent(() => currentContractPrice(config));

// --- Configuration updated by the user ---------------------------------------
gladys.onConfigUpdated(async (newConfig) => {
  logger.info('onConfigUpdated -> new configuration received');
  config = normalizeConfig(newConfig);
  // The loops captured the previous interval and thresholds: restart them.
  startBackgroundLoops();
  // The price rows follow the markup, VAT and thresholds.
  refreshWidgets(gladys);
});

// --- Connection lifecycle ----------------------------------------------------
gladys.on('connected', async () => {
  try {
    config = normalizeConfig(await gladys.getConfig());
    await gladys.publishDiscoveredDevices(buildDiscoveredDevices(gladys, config));
    startBackgroundLoops();
    refreshWidgets(gladys);
    await gladys.setConnectionStatus(true);
  } catch (err) {
    logger.error('Post-connection initialization failed', err);
    await gladys
      .setConnectionStatus(false, {
        en: 'Initialization failed, check the integration logs.',
        fr: "L'initialisation a échoué, consultez les logs de l'intégration.",
        de: 'Die Initialisierung ist fehlgeschlagen, siehe Protokolle der Integration.',
        es: 'La inicialización falló, consulta los registros de la integración.',
      })
      .catch(() => {});
  }
});

gladys.on('disconnected', () => {
  stopBackgroundLoops();
});

function startBackgroundLoops() {
  stopBackgroundLoops();
  pushCleanups = DEVICE_BLUEPRINTS.filter((bp) => typeof bp.startPush === 'function').map((bp) =>
    bp.startPush(gladys, config),
  );
}

function stopBackgroundLoops() {
  for (const cleanup of pushCleanups) {
    try {
      cleanup?.();
    } catch (err) {
      logger.error('Background loop cleanup failed', err);
    }
  }
  pushCleanups = [];
}

// --- Graceful shutdown -------------------------------------------------------
gladys.handleShutdown((signal) => {
  logger.info(`Received ${signal} -> graceful shutdown`);
  stopBackgroundLoops();
});

// --- Startup -----------------------------------------------------------------
logger.info('Starting the Vattenfall Nederland integration...');
gladys.connect().catch((err) => {
  logger.error('Initial connection failed', err);
  process.exit(1);
});
