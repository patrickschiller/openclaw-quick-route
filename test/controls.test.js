import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import plugin from '../index.js';

const home = resolve('synthetic-home');
const project = resolve('synthetic-private-worktree');
const context = {
  agentId: 'main', sessionKey: 'example-session-key', sessionId: 'example-session-id',
  modelProviderId: 'proof', modelId: 'primary', trigger: 'user',
  activeProjectKeys: ['path:' + home], workspaceDir: home,
};
const work = { activeProjectKeys: ['org/example-project'], workspaceDir: project };
const admin = { gatewayClientScopes: ['operator.admin'] };
const fast = { providerOverride: 'proof', modelOverride: 'fast', fallbacksOverride: ['proof/primary'] };
const sample = 'Längster Fluss der Welt?';

function fixture(db = new Map(), config = {}) {
  const logs = [];
  let handler, hook, unavailable = false;
  const settings = { model: 'proof/primary', utilityModel: 'proof/fast', workspace: home, ...config };
  const host = { agents: { entries: { main: settings, other: settings } } };
  plugin.register({
    config: host,
    runtime: {
      config: { current: () => host },
      state: {
        openKeyedStoreV2({ namespace, retention }) {
          assert.equal(namespace, 'policy-v1');
          assert.equal(retention, 'retained');
          return {
            async lookup(k) {
              if (unavailable) throw new Error('confidential store detail');
              return db.get(k);
            },
            async register(k, v, opts) { opts.assertCurrent(); db.set(k, v); },
            async delete(k, opts) { opts.assertCurrent(); return db.delete(k); },
          };
        },
      },
    },
    logger: { info: line => logs.push(line) },
    on(name, fn) { assert.equal(name, 'before_model_resolve'); hook = fn; },
    registerCommand(cmd) {
      assert.equal(cmd.name, 'quickroute');
      assert.equal(cmd.requireAuth, true);
      assert.deepEqual(cmd.requiredScopes, ['operator.write']);
      handler = cmd.handler;
    },
  });
  assert.equal(typeof handler, 'function');
  assert.equal(typeof hook, 'function');
  return {
    settings, logs, db,
    fail() { unavailable = true; },
    turn: (prompt = sample, ctx = {}, event = {}) => hook({ prompt, ...event }, { ...context, ...ctx }),
    command: async (args, ctx = {}) => (await handler({
      ...context, args, isAuthorizedSender: true, gatewayClientScopes: ['operator.write'], ...ctx,
    })).text,
  };
}

test('auto is per-turn and never re-routes a recovery or a manual choice', async () => {
  const f = fixture();
  for (const [prompt, expected] of [
    [sample, fast], ['Und in Europa?', undefined], ['Was bedeutet API?', fast],
    ['Bitte schreibe ein Shell-Skript.', undefined], ['Translate to German: Good morning.', fast],
    ['Wie hoch ist der Steuersatz?', undefined], ['Formuliere freundlicher: Ich kann nicht.', fast],
  ]) assert.deepEqual(await f.turn(prompt), expected);
  for (const override of [
    { modelId: 'manual' }, { modelId: 'fast' }, { modelProviderId: 'manual' },
    { modelSelectionLocked: true }, { sessionId: undefined }, { sessionKey: '' },
    { trigger: 'cron' }, { inputProvenance: {} }, { jobId: 'job' }, { trigger: 'subagent' },
    { turnTainted: 'unknown' }, { turnTainted: true }, { trigger: 'heartbeat' },
    { hookInvocation: { assertActive() { throw Error('cancelled'); } } },
  ]) assert.equal(await f.turn(sample, override), undefined);
  for (const attachments of [null, 'text', [{}], [{ kind: 'document' }]]) {
    assert.equal(await f.turn(sample, {}, { attachments }), undefined);
  }
  assert.equal(f.logs.length, 0);
  assert.equal(f.db.size, 0);
});

test('shadow does not modify models or fallbacks, only records fixed decision labels', async () => {
  const f = fixture();
  await f.command('shadow');
  assert.equal(await f.turn('Was ist ein Marmorkuchen?'), undefined);
  assert.equal(await f.turn('Was kostet es heute?'), undefined);
  const report = await f.command('status');
  assert.match(report, /shadow/);
  assert.match(report, /utility=1, selected=1/);
  assert.equal(f.logs.length, 2);
  assert.match(f.logs[0], /shadow target=utility/);
  assert.match(f.logs[1], /shadow target=selected/);
  assert.equal(await f.turn(sample, work), undefined);
  for (const [key, value] of f.db) {
    assert.match(key, /^[a-f0-9]{64}$/);
    assert.equal(value, 'shadow');
  }
  assert.doesNotMatch(JSON.stringify([report, await f.command('status'), f.logs, [...f.db]]),
    /Marmorkuchen|kostet|Fluss|example-session|example-project|synthetic-private|proof|org\//i);
  assert.equal(await fixture(f.db).turn(), undefined);
  assert.deepEqual(await f.turn(sample, { sessionKey: 'other-chat' }), fast);
  assert.deepEqual(await f.turn(sample, { sessionId: 'new-session' }), fast);
  assert.deepEqual(await f.turn(sample, { agentId: 'other' }), fast);
  await f.command('auto');
  assert.deepEqual(await f.turn(), fast);
  await f.command('off');
  assert.equal(await f.turn(), undefined);
  await f.command('reset');
  assert.equal(f.db.size, 0);
  assert.deepEqual(await f.turn(), fast);
});

test('agent defaults require admin and do not cross agents; chat preference wins', async () => {
  const f = fixture();
  assert.match(await f.command('agent shadow'), /requires?/);
  assert.deepEqual(await f.turn(), fast);
  assert.match(await f.command('agent shadow', admin), /Effective here: shadow/);
  assert.equal(await f.turn(), undefined);
  assert.deepEqual(await f.turn(sample, { agentId: 'other' }), fast);
  await f.command('auto');
  assert.deepEqual(await f.turn(), fast);
  assert.equal(await f.turn(sample, { sessionKey: 'other-chat' }), undefined);
  await f.command('reset');
  await f.command('agent reset', admin);
  assert.equal(f.db.size, 0);
  assert.deepEqual(await f.turn(), fast);
});

test('project access needs an admin and an observed matching chat/project/model pair', async () => {
  const f = fixture();
  assert.match(await f.command('project on', admin), /first ask/);
  assert.equal(await f.turn(sample, work), undefined);
  assert.match(await f.command('status'), /project-consent/);
  assert.match(await f.command('project on'), /requires/);
  assert.equal(await f.turn(sample, work), undefined);
  assert.match(await f.command('project on', admin), /granted/);
  assert.deepEqual(await f.turn(sample, work), fast);
  assert.equal(await f.turn('Wie viele Commits hat dieses Repo?', work), undefined);
  assert.equal(await f.turn(sample, { ...work, turnTainted: true }), undefined);
  assert.equal(await f.turn(sample, { ...work, modelId: 'manual' }), undefined);
  assert.equal(await f.turn(sample, { ...work, sessionId: 'new' }), undefined);
  assert.equal(await fixture(f.db).turn(sample, work), undefined);
  assert.deepEqual(await f.turn(sample, work), fast);
  assert.equal(await f.turn(sample, { ...work, activeProjectKeys: ['other'] }), undefined);
  assert.equal(await f.turn(sample, work), undefined);
  await f.command('project on', admin);
  f.settings.utilityModel = 'proof/new-model';
  assert.equal(await f.turn(sample, work), undefined);
  f.settings.utilityModel = 'another/fast';
  assert.equal(await f.turn(sample, work), undefined);
  assert.doesNotMatch(await f.command('project on', admin), /granted/);
  assert.equal(await f.turn(sample, work), undefined);
});

test('project scope rejects ambiguous metadata, revocation and shadow bypass', async () => {
  const f = fixture();
  await f.command('shadow');
  await f.turn(sample, work);
  await f.command('project on', admin);
  assert.equal(await f.turn(sample, work), undefined);
  assert.match(await f.command('status'), /would choose utility/);
  await f.command('auto');
  assert.deepEqual(await f.turn(sample, work), fast);
  await f.command('project off');
  assert.equal(await f.turn(sample, work), undefined);
  for (const keys of [['a', 'b'], [null], [''], 'not-an-array', null]) {
    assert.equal(await f.turn(sample, { ...work, activeProjectKeys: keys }), undefined);
    assert.doesNotMatch(await f.command('project on', admin), /granted/);
  }
});

test('malformed state, unavailable storage and authorization errors fail closed', async () => {
  const f = fixture();
  assert.match(await f.command('shadow', { isAuthorizedSender: false, ...admin }), /not authorized/);
  assert.match(await f.command('shadow', { gatewayClientScopes: [] }), /not authorized/);
  assert.match(await f.command('agent auto', { gatewayClientScopes: [], senderIsOwner: true }), /not authorized/);
  const owner = { senderIsOwner: true, gatewayClientScopes: undefined, assertOwnerCurrent: () => { throw Error('revoked'); } };
  assert.match(await f.command('shadow', owner), /unavailable/);
  assert.match(await f.command('unknown data'), /Use \/quickroute/);
  assert.equal(f.db.size, 0);
  await f.command('shadow');
  const key = [...f.db.keys()][0];
  f.db.set(key, 'bogus');
  assert.equal(await f.turn(), undefined);
  f.fail();
  assert.equal(await f.turn(), undefined);
  assert.doesNotMatch(await f.command('status'), /confidential/);
});
