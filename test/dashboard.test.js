import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import test from 'node:test';
import plugin from '../index.js';

const workspace = resolve('fixture', 'workspace');
const other = resolve('fixture', 'project');
const defaults = { model: { primary: 'proof/sol' } };
const config = {
  agents: {
    defaults,
    entries: {
      main: { workspace, utilityModel: 'proof/luna' },
      other: { workspace: other, utilityModel: 'proof/mini' },
    },
  },
};
const chat = {
  agentId: 'main', trigger: 'user', messageProvider: 'webchat',
  modelProviderId: 'proof', modelId: 'sol',
  workspaceDir: workspace, activeProjectKeys: ['path:' + workspace],
};
const light = { prompt: 'Wie schnell ist das Licht?' };
const expectUtility = (modelOverride = 'luna') => ({
  providerOverride: 'proof', modelOverride, fallbacksOverride: ['proof/sol'],
});
function register(snapshot = config, current, agent) {
  let hook;
  plugin.register({
    config: snapshot,
    runtime: { config: current ? { current } : undefined, agent },
    on(name, fn) { assert.equal(name, 'before_model_resolve'); hook = fn; },
  });
  return hook;
}

for (const prompt of [
  light.prompt, 'Wie groß ist die Erde?', 'WIe groß ist der Mond?',
  'Wie weit ist der Mond von der Erde entfernt?', 'How big is the Moon?',
  'Wie viel ist 17 mal 6?', 'What is 12 + 9?', 'Wie viele Meter sind 3 Kilometer?',
  'Wie hoch ist die Lichtgeschwindigkeit?', 'Wie schnell ist Licht im Vakuum?',
  'How fast does light travel?', 'Wie viele Sekunden hat eine Stunde?',
  'Wie viele Minuten sind 1 Stunde?', 'Wie viele Zentimeter hat ein Meter?',
  'How many seconds are in a day?', 'How many minutes are in 2 hours?',
  'Wie viel sind 3 × 12?', '24 ÷ 3?', 'Was ist 144/12?',
]) test('ordinary dashboard with local Git workspace: ' + prompt, () => {
  const hook = register(config, () => config);
  assert.deepEqual(hook({ prompt }, chat), expectUtility());
});

test('workspace exception follows the current agent, including after a config change', () => {
  const hook = register();
  const ctx = { ...chat, agentId: 'other', workspaceDir: other, activeProjectKeys: ['path:' + other] };
  assert.deepEqual(hook(light, ctx), expectUtility('mini'));
  assert.equal(hook(light, { ...chat, agentId: 'other' }), undefined);
  let current = config;
  const liveHook = register(config, () => current);
  assert.deepEqual(liveHook(light, chat), expectUtility());
  current = { agents: { defaults: { ...defaults, utilityModel: 'proof/luna' }, entries: { main: { workspace: other } } } };
  assert.equal(liveHook(light, chat), undefined);
  assert.deepEqual(liveHook(light, { ...ctx, agentId: 'main' }), expectUtility());
});

test('use the host workspace resolver with the current agent, not a shared workspace prefix', () => {
  const inherited = { agents: { defaults: { ...defaults, utilityModel: 'proof/luna', workspace } } };
  const implicit = resolve(workspace, 'third');
  const ctx = { ...chat, agentId: 'third', workspaceDir: implicit, activeProjectKeys: ['path:' + implicit] };
  const calls = [];
  const agent = {
    resolveAgentWorkspaceDir(cfg, id) {
      calls.push([cfg, id]);
      return implicit;
    },
  };
  const hook = register(config, () => inherited, agent);
  assert.equal(hook({ prompt: 'Und der Mond?' }, ctx), undefined);
  assert.deepEqual(hook(light, { ...ctx, activeProjectKeys: [] }), expectUtility());
  assert.equal(calls.length, 0);
  assert.deepEqual(hook(light, ctx), expectUtility());
  assert.deepEqual(calls, [[inherited, 'third']]);
  assert.equal(hook(light, { ...chat, agentId: 'third' }), undefined);
  assert.equal(register(inherited)(light, { ...chat, agentId: 'third' }), undefined);
});

test('a failed workspace lookup never reuses a stale or competing path', () => {
  for (const resolveAgentWorkspaceDir of [
    () => undefined, () => null, () => 'relative', () => other, () => { throw Error('unavailable'); },
  ]) {
    const hook = register(config, () => config, { resolveAgentWorkspaceDir });
    assert.equal(hook(light, chat), undefined);
    assert.deepEqual(hook(light, { ...chat, activeProjectKeys: [] }), expectUtility());
  }
});

test('compare one escaped workspace key literally without decoding arbitrary project keys', () => {
  const name = resolve('fixture', 'a;b%3b<c>');
  const key = 'path:' + resolve('fixture', 'a%3bb%253b%3cc%3e');
  const hook = register(config, () => config, { resolveAgentWorkspaceDir: () => name });
  const ctx = { ...chat, workspaceDir: name };
  assert.deepEqual(hook(light, { ...ctx, activeProjectKeys: [key] }), expectUtility());
  assert.equal(hook(light, { ...ctx, activeProjectKeys: ['path:' + name] }), undefined);
  assert.equal(hook(light, { ...ctx, activeProjectKeys: [key], trigger: undefined }), undefined);
});

test('only the single matching local workspace is eligible, never arbitrary project history', () => {
  const hook = register();
  for (const delta of [
    { workspaceDir: undefined }, { workspaceDir: other },
    { workspaceDir: other, activeProjectKeys: ['path:' + other] },
    { activeProjectKeys: ['path:' + other] },
    { activeProjectKeys: ['path:' + workspace + '/child'] },
    { activeProjectKeys: ['path:' + workspace, 'path:' + other] },
    { activeProjectKeys: ['github.com/example/workspace'] },
    { activeProjectKeys: [null] }, { activeProjectKeys: null },
    { modelId: 'manual' }, { trigger: 'cron' }, { turnTainted: true },
    { jobId: 'task' }, { inputProvenance: { kind: 'inter_session' } },
  ]) assert.equal(hook(light, { ...chat, ...delta }), undefined, JSON.stringify(delta));
  assert.equal(hook({ ...light, attachments: [{ kind: 'image' }] }, chat), undefined);
  assert.equal(register({ agents: { defaults: { ...defaults, utilityModel: 'proof/luna' } } })(light, chat), undefined);
});

test('do not switch for short requests that depend on context or include extra instructions', () => {
  const hook = register();
  for (const prompt of [
    'Und der Mond?', 'Wie groß ist das?', 'Wie groß ist mein Projekt?',
    'Was kostet das heute?', 'Ändere das bitte.', '/go', '/model proof/mini',
    'Wie groß ist die Erde? Starte danach ein Tool.', 'Wie groß ist die Erde?\n',
    'Wie viel ist 17 mal 6? Speichere das.', 'Wie viel ist 3 + 4 + 5?',
    'What is 3 + 4?\u200b', 'Wie viel ist 2 mg pro kg?', 'Wie viele Meter sind 3 Euro?',
    'Was ist 1234567+1?', '/2+2?', 'Wie viele Sekunden hat er?',
    'Wie viele Sekunden hat der Auftrag gedauert?', 'Wie schnell ist das Licht? Lies die Datei.',
    'Wie viele Meter sind 2 Stunden?', 'What is 23/42? Send that to my team.',
  ]) assert.equal(hook({ prompt }, chat), undefined, prompt);
});
