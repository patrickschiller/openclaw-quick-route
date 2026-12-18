import { createHash } from 'node:crypto';
import { classifyIntent } from './intent.js';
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

// An agent home may be a Git root. A separate project must be explicitly
// approved for this chat, provider and pair. Do not retain the raw key or path.
function workspacePolicy(ctx, explicitPath, cfg, resolveWorkspace, refs) {
  const keys = ctx.activeProjectKeys;
  if (keys === undefined || (Array.isArray(keys) && keys.length === 0)) {
    // An explicitly different workspace is not an implicit home, even if a
    // connector omitted project metadata. No identity means no opt-in.
    if (explicitPath && ctx.workspaceDir && ctx.workspaceDir !== explicitPath) return;
    return 'home';
  }
  if (!Array.isArray(keys) || keys.length !== 1 || ctx.trigger !== 'user' ||
      typeof keys[0] !== 'string' || !keys[0].trim() || keys[0].length > 4096 ||
      typeof ctx.workspaceDir !== 'string' || !isAbsolute(ctx.workspaceDir)) return;
  let workspace;
  try {
    workspace = resolveWorkspace ? resolveWorkspace(cfg, ctx.agentId, explicitPath) : explicitPath;
  } catch {
    return;
  }
  if (typeof workspace !== 'string' || !isAbsolute(workspace)) return;
  const homeKey = workspace.replaceAll('%', '%25').replaceAll(';', '%3b')
    .replaceAll('<', '%3c').replaceAll('>', '%3e').replaceAll('\r', '%0d').replaceAll('\n', '%0a');
  if (ctx.workspaceDir === workspace && keys[0] === 'path:' + homeKey) return 'home';
  if (refs.utility.provider !== refs.primary.provider || !ctx.sessionId || !ctx.sessionKey) return;
  return createHash('sha256').update(JSON.stringify([
    ctx.agentId, ctx.sessionKey, ctx.sessionId, ctx.workspaceDir, keys[0], refs.primary, refs.utility,
  ])).digest('hex');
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
  return (event, context, controls = {}) => {
    // All decision tags are finite constants, never copied from the prompt.
    const keep = reason => {
      controls.observe?.({ target: 'selected', reason });
      return undefined;
    };
    if (!event || !context || !agentIdValid(context.agentId)) return keep('no-agent');
    if (context.trigger !== undefined && context.trigger !== 'user') return keep('non-user');
    if (context.jobId !== undefined || context.inputProvenance !== undefined ||
        (context.turnTainted !== undefined && context.turnTainted !== false)) return keep('provenance');
    if (event.attachments !== undefined && (!Array.isArray(event.attachments) ||
        event.attachments.length !== 0)) return keep('attachments');
    if (context.modelSelectionLocked === true) return keep('model-locked');

    const task = classifyIntent(event.prompt);
    if (context.trigger === undefined && !isStandaloneFactQuestion(event.prompt, task)) {
      return keep('unconfirmed-user');
    }
    if (task.intent === 'primary') return keep(task.reason);
    let cfg = hostConfig;
    if (readConfig) {
      try { cfg = readConfig(); } catch { return keep('config-unavailable'); }
      if (!isPlainObject(cfg)) return keep('config-unavailable');
    }
    const refs = startupRefs ? startupRefs(context.agentId) : resolveAgentModelRefs(cfg, context.agentId);
    if (!refs) return keep('model-pair');
    if (context.modelProviderId !== refs.primary.provider || context.modelId !== refs.primary.model) {
      return keep('model-override');
    }
    const workspace = workspacePolicy(context, refs.workspace, cfg, resolveWorkspace, refs);
    if (workspace === undefined) return keep('project-protected');
    const project = workspace === 'home' ? undefined : workspace;
    if (project && project !== controls.permit) {
      controls.observe?.({ target: 'selected', reason: 'project-consent', project });
      return;
    }
    controls.observe?.({ target: 'utility', ...task, project });
    if (controls.shadow) return;
    // The host owns failover and suppresses re-routing of a recovery attempt.
    return {
      providerOverride: refs.utility.provider,
      modelOverride: refs.utility.model,
      fallbacksOverride: [refs.primary.provider + '/' + refs.primary.model],
    };
  };
}
