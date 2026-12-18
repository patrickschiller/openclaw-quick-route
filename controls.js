import { createHash } from 'node:crypto';

// Save explicit preferences only. Metrics and project grants belong to this
// plugin instance and expire; neither prompt text nor session IDs are logged.
const modes = new Set(['auto', 'shadow', 'off']);
const maxChats = 256;
const idleMs = 30 * 60_000;
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const help = 'Use /quickroute status | auto | shadow | off | reset | project on | project off | agent auto | agent shadow | agent off | agent reset.';
const noState = 'Quick Route: preferences unavailable. Keeping the selected model.';
const valid = t => typeof t === 'string' && t.length > 0 && t.length <= 2048;
function scope(ctx) {
  if (!valid(ctx.agentId) || !valid(ctx.sessionKey) || !valid(ctx.sessionId)) return;
  return {
    chat: digest(['chat', ctx.agentId, ctx.sessionKey, ctx.sessionId]),
    agent: digest(['agent', ctx.agentId]),
  };
}

function status(mode, entry) {
  const d = entry?.last;
  const last = d ? [
    d.shadow ? 'would choose' : 'recommended', d.target, d.reason,
    ...(d.intent ? [d.intent, 'score=' + d.confidence] : []),
  ].join(' ') : 'no recent decision';
  const extra = entry?.candidate
    ? ' Project protected. Admin: /quickroute project on permits the utility model to see the full chat and project context.'
    : entry?.permit ? ' Project permission active for the observed workspace and model pair.' : '';
  return 'Quick Route: ' + mode + '. Last: ' + last + '. Recent: utility=' + (entry?.utility ?? 0) +
    ', selected=' + (entry?.selected ?? 0) + '.' + extra + '\n' + help;
}

export function withControls(api, route) {
  // Minimal hook-only adapters do not expose OpenClaw's command surface.
  if (!('registerCommand' in api)) return route;
  const recent = new Map();
  function peek(key) {
    const entry = recent.get(key);
    if (entry && entry.until > Date.now()) return entry;
    recent.delete(key);
  }
  function remember(key, entry) {
    recent.delete(key);
    if (recent.size >= maxChats) recent.delete(recent.keys().next().value);
    recent.set(key, { ...entry, until: Date.now() + idleMs });
  }
  let store;
  const preferences = () => store ??= api.runtime.state.openKeyedStoreV2({
    namespace: 'policy-v1', retention: 'retained',
  });
  async function effective(keys) {
    const db = preferences();
    const [chat, agent] = await Promise.all([db.lookup(keys.chat), db.lookup(keys.agent)]);
    if ([chat, agent].some(value => value !== undefined && !modes.has(value))) return 'off';
    return chat ?? agent ?? 'auto';
  }

  api.registerCommand({
    name: 'quickroute',
    description: 'Inspect or change the Quick Route policy in this chat.',
    acceptsArgs: true,
    requireAuth: true,
    requiredScopes: ['operator.write'],
    exposeSenderIsOwner: true,
    async handler(ctx) {
      const scopes = ctx.gatewayClientScopes;
      const owner = scopes === undefined && ctx.senderIsOwner === true;
      const admin = owner || (Array.isArray(scopes) && scopes.includes('operator.admin'));
      if (ctx.isAuthorizedSender !== true ||
          (!admin && !(Array.isArray(scopes) && scopes.includes('operator.write')))) {
        return { text: 'Quick Route: not authorized.' };
      }
      const keys = scope(ctx);
      if (!keys) return { text: 'Quick Route: use this command in an established chat.' };
      if (ctx.args !== undefined && typeof ctx.args !== 'string') return { text: help };
      const arg = (ctx.args ?? '').trim().toLowerCase();
      const entry = peek(keys.chat);
      const assertCurrent = () => { if (owner) ctx.assertOwnerCurrent?.(); };
      try {
        assertCurrent();
        if (arg === '' || arg === 'status') return { text: status(await effective(keys), entry) };
        if (arg === 'project on' || arg === 'project off') {
          const enable = arg === 'project on';
          if (enable && !admin) return { text: 'Quick Route: project access requires an owner or operator.admin.' };
          if (enable && !entry?.candidate) return {
            text: 'Quick Route: first ask a standalone question on the configured primary in a single, same-provider project. Check /quickroute status.',
          };
          remember(keys.chat, { ...entry, permit: enable ? entry.candidate : undefined, candidate: undefined });
          return { text: enable
            ? 'Quick Route: project access granted for this chat and model pair. The utility may receive full project context. Revoke with /quickroute project off.'
            : 'Quick Route: project access revoked.' };
        }

        const agent = arg.startsWith('agent ');
        const mode = agent ? arg.slice(6) : arg;
        if (agent && !admin) return { text: 'Quick Route: agent defaults require an owner or operator.admin.' };
        if (mode !== 'reset' && !modes.has(mode)) return { text: help };
        const key = agent ? keys.agent : keys.chat;
        if (mode === 'reset') await preferences().delete(key, { assertCurrent });
        else await preferences().register(key, mode, { assertCurrent });
        if (agent) {
          for (const [k, item] of recent) if (item.agent === keys.agent) recent.delete(k);
        } else if (mode === 'off' || mode === 'reset') recent.delete(key);
        else if (entry) remember(key, { agent: keys.agent, permit: entry.permit, candidate: entry.candidate });
        const label = agent ? 'Agent default' : 'Chat';
        return { text: 'Quick Route: ' + label + ' ' + mode + '. Effective here: ' + await effective(keys) + '.' };
      } catch {
        return { text: noState };
      }
    },
  });

  return async (event, ctx) => {
    if (!ctx || (ctx.trigger !== undefined && ctx.trigger !== 'user') || ctx.jobId !== undefined ||
        ctx.inputProvenance !== undefined || (ctx.turnTainted !== undefined && ctx.turnTainted !== false)) return;
    const keys = scope(ctx);
    if (!keys) return;
    try {
      const mode = await effective(keys);
      ctx.hookInvocation?.assertActive?.();
      if (mode === 'off') return;
      const prev = peek(keys.chat);
      const shadow = mode === 'shadow';
      return route(event, ctx, {
        shadow,
        permit: prev?.permit,
        observe(decision) {
          const { project, ...last } = decision;
          const consent = last.reason === 'project-consent';
          remember(keys.chat, {
            agent: keys.agent, last: { ...last, shadow },
            utility: (prev?.utility ?? 0) + Number(last.target === 'utility'),
            selected: (prev?.selected ?? 0) + Number(last.target === 'selected'),
            permit: consent ? undefined : prev?.permit,
            candidate: consent ? project : undefined,
          });
          if (shadow) api.logger?.info?.('quick-route shadow target=' + last.target +
            ' reason=' + last.reason + (last.intent ? ' intent=' + last.intent + ' score=' + last.confidence : ''));
        },
      });
    } catch {
      // State can be revoked while a turn is prepared. Never fail into auto.
      return;
    }
  };
}
