import { isAbsolute } from 'node:path';
import { isStandaloneFactQuestion } from './classifier.js';

const ownKeysOnly = (value, keys) => value !== null && typeof value === 'object' &&
  !Array.isArray(value) && Object.keys(value).every((key) => keys.includes(key));
const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const providerId = (value) => typeof value === 'string' && /^[a-z0-9][a-z0-9_-]{0,63}$/u.test(value);
const modelId = (value) => typeof value === 'string' && value.length <= 160 &&
  /^[A-Za-z0-9][A-Za-z0-9._:/-]*$/u.test(value);
const agentIdValid = (value) => typeof value === 'string' &&
  /^[a-z0-9][a-z0-9_-]{0,63}$/u.test(value);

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
 * snapshot. Per-agent setting wins over `agents.defaults`; an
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
    if (agentId !== undefined && Object.hasOwn(agents.entries, agentId)) {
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
  // defaults.workspace can be the parent of an agent-specific workspace.
  // Without a host resolver only an explicit per-agent path is unambiguous.
  return { primary, utility, workspace: entry?.workspace };
};

// OpenClaw also reports a Git-initialized agent home as an active repository.
// Only recognize its exact local key; never infer a home from a session name,
// a path prefix, a remote repository identity, or a previous turn's project.
function allowsWorkspace(context, explicitPath, cfg, resolveWorkspace) {
  const keys = context.activeProjectKeys;
  if (keys === undefined) return true;
  if (!Array.isArray(keys)) return false;
  if (keys.length === 0) return true;
  if (keys.length !== 1 || context.trigger !== 'user' ||
      typeof keys[0] !== 'string' || !keys[0].startsWith('path:')) return false;
  let workspace;
  try {
    workspace = resolveWorkspace ? resolveWorkspace(cfg, context.agentId, explicitPath) : explicitPath;
  } catch {
    return false;
  }
  if (typeof workspace !== 'string' || !isAbsolute(workspace) ||
      context.workspaceDir !== workspace) return false;
  // Match OpenClaw's local project-key escaping, without decoding untrusted keys.
  const key = workspace.replaceAll('%', '%25').replaceAll(';', '%3b')
    .replaceAll('<', '%3c').replaceAll('>', '%3e').replaceAll('\r', '%0d').replaceAll('\n', '%0a');
  return keys[0] === 'path:' + key;
}

/** Read the current snapshot when supported; older hosts use registration-time settings. */
export function createRouter(config, hostConfig, readConfig, resolveWorkspace) {
  if (config !== undefined && !ownKeysOnly(config, [])) return () => undefined;
  let startupRefs;
  if (!readConfig) {
    const agents = hostConfig?.agents;
    if (!isPlainObject(hostConfig) || !isPlainObject(agents) ||
        (agents.entries !== undefined && !isPlainObject(agents.entries))) {
      return () => undefined;
    }
    const defaults = resolveAgentModelRefs(hostConfig);
    const resolved = new Map(
      Object.keys(agents.entries ?? {}).filter(agentIdValid)
        .map((id) => [id, resolveAgentModelRefs(hostConfig, id)]),
    );
    startupRefs = (id) => resolved.has(id) ? resolved.get(id) : defaults;
  }
  return (event, context) => {
    if (!event || !context || !agentIdValid(context.agentId)) return;
    // Host omits trigger for some ordinary user paths. Known non-user paths abstain.
    if (context.trigger !== undefined && context.trigger !== 'user') return;
    if (context.jobId !== undefined || context.inputProvenance !== undefined ||
        context.turnTainted === true || context.turnTainted === 'unknown') return;
    if (event.attachments !== undefined &&
        (!Array.isArray(event.attachments) || event.attachments.length !== 0)) return;
    if (!isStandaloneFactQuestion(event.prompt)) return;
    let cfg = hostConfig;
    if (readConfig) {
      try {
        cfg = readConfig();
      } catch {
        return;
      }
      if (!isPlainObject(cfg)) return;
    }
    const refs = startupRefs ? startupRefs(context.agentId) : resolveAgentModelRefs(cfg, context.agentId);
    // Manual-model safeguard: route only while the turn is on the configured primary.
    if (!refs || context.modelProviderId !== refs.primary.provider ||
        context.modelId !== refs.primary.model) return;
    if (!allowsWorkspace(context, refs.workspace, cfg, resolveWorkspace)) return;
    return {
      providerOverride: refs.utility.provider,
      modelOverride: refs.utility.model,
      // Recovery for a routed turn returns to the configured primary; host-owned chain
      // keeps the recovery candidate from being re-routed back to the utility model.
      fallbacksOverride: [`${refs.primary.provider}/${refs.primary.model}`],
    };
  };
}
