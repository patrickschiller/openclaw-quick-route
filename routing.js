import { isStandaloneFactQuestion } from './classifier.js';

const ownKeysOnly = (value, keys) => value !== null && typeof value === 'object' &&
  !Array.isArray(value) && Object.keys(value).every((key) => keys.includes(key));
const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const providerId = (value) => typeof value === 'string' && /^[a-z0-9][a-z0-9_-]{0,63}$/u.test(value);
const modelId = (value) => typeof value === 'string' && value.length <= 160 &&
  /^[A-Za-z0-9][A-Za-z0-9._:/-]*$/u.test(value);
const pairValid = (value) => ownKeysOnly(value, ['provider', 'model']) &&
  providerId(value.provider) && modelId(value.model);
const agentIdValid = (value) => typeof value === 'string' &&
  /^[a-z0-9][a-z0-9_-]{0,63}$/u.test(value) && value !== 'main';

/**
 * Parse a configured model setting into a concrete { provider, model } pair.
 *
 * Supported (unambiguous) forms only; everything else fails closed:
 * - "provider/model" string (host parseProviderModelRef semantics: first slash splits,
 *   the model segment may itself contain slashes, e.g. "openai/Meta-Llama/Llama-3.3").
 * - { primary: "provider/model", fallbacks?: [...] } object; `fallbacks` are ignored for
 *   routing (the router owns its recovery chain) but must be an array when present.
 *
 * Rejected: unset, empty string (explicitly disables utility routing), bare alias (no "/"),
 * trailing auth profile ("@..."), nested/unknown object keys, non-string primary, wrong types.
 */
const parseModelRefString = (text) => {
  const trimmed = text.trim();
  const slash = trimmed.indexOf('/');
  if (slash <= 0 || slash >= trimmed.length - 1) return undefined;
  const provider = trimmed.slice(0, slash).trim();
  const model = trimmed.slice(slash + 1).trim();
  if (!providerId(provider) || !modelId(model)) return undefined;
  return { provider, model };
};
const parseModelRef = (value) => {
  if (typeof value === 'string') return parseModelRefString(value);
  if (ownKeysOnly(value, ['primary', 'fallbacks'])) {
    if (value.fallbacks !== undefined && !Array.isArray(value.fallbacks)) return undefined;
    if (typeof value.primary !== 'string') return undefined;
    return parseModelRefString(value.primary);
  }
  return undefined;
};

/**
 * Read one agent's effective configured primary + utility model from the host config
 * snapshot (public `api.config`). Per-agent setting wins over `agents.defaults`; an
 * explicitly empty utility string disables utility routing instead of inheriting.
 * Returns undefined (fail closed) when either side is absent or unsupported, or when
 * utility equals primary (routing would be a no-op that still replaces fallbacks).
 */
const resolveAgentModelRefs = (cfg, agentId) => {
  const agents = cfg.agents;
  if (!isPlainObject(agents)) return undefined;
  let entry;
  if (agents.entries !== undefined) {
    if (!isPlainObject(agents.entries)) return undefined;
    if (Object.prototype.hasOwnProperty.call(agents.entries, agentId)) {
      entry = agents.entries[agentId];
      if (!isPlainObject(entry)) return undefined;
    }
  }
  let defaults;
  if (agents.defaults !== undefined) {
    if (!isPlainObject(agents.defaults)) return undefined;
    defaults = agents.defaults;
  }
  const utility = parseModelRef(entry?.utilityModel ?? defaults?.utilityModel);
  const primary = parseModelRef(entry?.model ?? defaults?.model);
  if (!utility || !primary) return undefined;
  if (utility.provider === primary.provider && utility.model === primary.model) return undefined;
  return { primary, utility };
};

/** Invalid/incomplete configuration fails closed, including callers bypassing schema validation. */
export function createRouter(config, hostConfig) {
  // Optional mode discriminator. Absent `mode` keeps the legacy explicit base/fast
  // routing below untouched; only the opt-in "utility" mode reads hostConfig.
  const mode = isPlainObject(config) ? config.mode : undefined;
  if (mode === 'utility') return createUtilityRouter(config, hostConfig);
  if (mode !== undefined) return () => undefined; // Unknown mode fails closed.
  if (!ownKeysOnly(config, ['agents', 'base', 'fast']) ||
      !Array.isArray(config.agents) || config.agents.length === 0 || config.agents.length > 32 ||
      !config.agents.every(agentIdValid) ||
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

/**
 * Opt-in utility mode: simple fact questions route to each agent's configured utility
 * model (host config), never to a plugin-declared pair. Gates mirror the explicit mode
 * exactly, plus the manual-model safeguard: the current turn must still be running on
 * the agent's configured primary, so a user-pinned model is never overridden.
 */
function createUtilityRouter(config, hostConfig) {
  // base/fast alongside mode:"utility" is ambiguous; the schema and this check both refuse it.
  if (!ownKeysOnly(config, ['agents', 'mode'])) return () => undefined;
  if (!Array.isArray(config.agents) || config.agents.length === 0 || config.agents.length > 32 ||
      !config.agents.every(agentIdValid) ||
      new Set(config.agents).size !== config.agents.length) {
    return () => undefined;
  }
  // The host config snapshot is required; an unusable snapshot fails closed.
  if (!isPlainObject(hostConfig)) return () => undefined;
  // Snapshot resolved pairs at registration; never retain an event, prompt or context.
  const agents = new Set(config.agents);
  const resolved = new Map();
  for (const agentId of config.agents) {
    const refs = resolveAgentModelRefs(hostConfig, agentId);
    if (refs) resolved.set(agentId, refs);
  }
  if (resolved.size === 0) return () => undefined;
  return (event, context) => {
    if (!event || !context || !agents.has(context.agentId)) return;
    const refs = resolved.get(context.agentId);
    if (!refs) return; // This agent's utility/primary is absent or unsupported.
    // Manual-model safeguard: route only while the turn is on the configured primary.
    if (context.modelProviderId !== refs.primary.provider ||
        context.modelId !== refs.primary.model) return;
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
      providerOverride: refs.utility.provider,
      modelOverride: refs.utility.model,
      // Recovery for a routed turn returns to the configured primary; host-owned chain
      // keeps the recovery candidate from being re-routed back to the utility model.
      fallbacksOverride: [`${refs.primary.provider}/${refs.primary.model}`],
    };
  };
}
