import { isStandaloneFactQuestion } from './classifier.js';

const ownKeysOnly = (value, keys) => value !== null && typeof value === 'object' &&
  !Array.isArray(value) && Object.keys(value).every((key) => keys.includes(key));
const providerId = (value) => typeof value === 'string' && /^[a-z0-9][a-z0-9_-]{0,63}$/u.test(value);
const modelId = (value) => typeof value === 'string' && value.length <= 160 &&
  /^[A-Za-z0-9][A-Za-z0-9._:/-]*$/u.test(value);
const pairValid = (value) => ownKeysOnly(value, ['provider', 'model']) &&
  providerId(value.provider) && modelId(value.model);

/** Invalid/incomplete configuration fails closed, including callers bypassing schema validation. */
export function createRouter(config) {
  if (!ownKeysOnly(config, ['agents', 'base', 'fast']) ||
      !Array.isArray(config.agents) || config.agents.length === 0 || config.agents.length > 32 ||
      !config.agents.every((id) => typeof id === 'string' && /^[a-z0-9][a-z0-9_-]{0,63}$/u.test(id) && id !== 'main') ||
      new Set(config.agents).size !== config.agents.length ||
      !pairValid(config.base) || !pairValid(config.fast) ||
      config.base.provider !== config.fast.provider || config.base.model === config.fast.model) {
    return () => undefined;
  }
  // Snapshot only config; never retain an event, prompt, context or result.
  const agents = new Set(config.agents);
  const base = { ...config.base };
  const fast = { ...config.fast };
  return (event, context) => {
    if (!event || !context || !agents.has(context.agentId) ||
        context.modelProviderId !== base.provider || context.modelId !== base.model) return;
    // Host omits trigger for some ordinary user paths. Known non-user paths abstain.
    if (context.trigger !== undefined && context.trigger !== 'user') return;
    if (context.jobId !== undefined || context.inputProvenance !== undefined ||
        context.turnTainted === true || context.turnTainted === 'unknown') return;
    if (context.activeProjectKeys !== undefined &&
        (!Array.isArray(context.activeProjectKeys) || context.activeProjectKeys.length !== 0)) return;
    if (event.attachments !== undefined &&
        (!Array.isArray(event.attachments) || event.attachments.length !== 0)) return;
    if (!isStandaloneFactQuestion(event.prompt)) return;
    return {
      providerOverride: fast.provider,
      modelOverride: fast.model,
      // Host-owned chain prevents re-routing the base recovery candidate back to fast.
      // Intentionally replaces (not merges) configured fallbacks for routed turns only.
      fallbacksOverride: [`${base.provider}/${base.model}`],
    };
  };
}
