import { withControls } from './controls.js';
import { createRouter } from './routing.js';

/** @type {import('openclaw/plugin-sdk/plugin-entry').OpenClawPluginDefinition} */
const plugin = {
  id: 'quick-route',
  name: 'Quick Route',
  description: 'Local, per-turn intent routing with shadow evaluation and project safeguards.',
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
    const route = createRouter(api.pluginConfig, api.config, readConfig, resolveWorkspace);
    api.on('before_model_resolve', withControls(api, route));
  },
};
export default plugin;
