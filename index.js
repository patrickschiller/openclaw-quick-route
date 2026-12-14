import { createRouter } from './routing.js';

/** @type {import('openclaw/plugin-sdk/plugin-entry').OpenClawPluginDefinition} */
const plugin = {
  id: 'quick-route',
  name: 'Quick Route',
  description: 'Conservative fact-question routing for configured OpenClaw utility models.',
  register(api) {
    const runtimeConfig = api.runtime?.config;
    const readConfig = typeof runtimeConfig?.current === 'function'
      ? () => runtimeConfig.current()
      : undefined;
    const resolveWorkspace = (cfg, id, explicitPath) => {
      const agent = api.runtime?.agent;
      return typeof agent?.resolveAgentWorkspaceDir === 'function'
        ? agent.resolveAgentWorkspaceDir(cfg, id)
        : explicitPath;
    };
    api.on('before_model_resolve', createRouter(api.pluginConfig, api.config, readConfig, resolveWorkspace));
  },
};
export default plugin;
