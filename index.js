import { createRouter } from './routing.js';

/** @type {import('openclaw/plugin-sdk/plugin-entry').OpenClawPluginDefinition} */
const plugin = {
  id: 'quick-route',
  name: 'Quick Route',
  description: 'Conservative fact-question routing for explicitly opted-in dedicated agents.',
  register(api) {
    // The opt-in utility mode is the only path that reads the broader public host
    // config snapshot (api.config); explicit base/fast routing never touches it.
    const pluginConfig = api.pluginConfig;
    const hostConfig =
      pluginConfig !== null && typeof pluginConfig === 'object' && !Array.isArray(pluginConfig) &&
      pluginConfig.mode === 'utility'
        ? api.config
        : undefined;
    api.on('before_model_resolve', createRouter(pluginConfig, hostConfig));
  },
};
export default plugin;
