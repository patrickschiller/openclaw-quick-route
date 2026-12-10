import { createRouter } from './routing.js';

/** @type {import('openclaw/plugin-sdk/plugin-entry').OpenClawPluginDefinition} */
const plugin = {
  id: 'quick-route',
  name: 'Quick Route',
  description: 'Conservative fact-question routing for explicitly opted-in dedicated agents.',
  register(api) {
    api.on('before_model_resolve', createRouter(api.pluginConfig));
  },
};
export default plugin;
