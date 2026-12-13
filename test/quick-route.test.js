import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import plugin from '../index.js';
import { isStandaloneFactQuestion } from '../classifier.js';
import { createRouter } from '../routing.js';

const config = () => ({ agents: ['quick-facts'], base: {provider:'local',model:'base'}, fast:{provider:'local',model:'fast'} });
const context = () => ({agentId:'quick-facts',modelProviderId:'local',modelId:'base'});
const event = () => ({prompt:'What is a prime number?'});
const expected = {providerOverride:'local',modelOverride:'fast',fallbacksOverride:['local/base']};

for (const prompt of [
  'Wie schnell ist Licht?', 'What is the speed of light?',
  'What is the chemical symbol for oxygen?', 'Was ist das chemische Symbol für Eisen?',
  'How many sides does a triangle have?', 'Wie viele Seiten hat ein Quadrat?',
  'How many minutes are in an hour?', 'Wie viele Sekunden hat eine Minute?',
  'What is a prime number?', 'Was ist Photosynthese?', 'Was ist Fotosynthese?',
  'Which planet is known as the red planet?', 'Welcher Planet wird als roter Planet bezeichnet?',
  '  WHAT IS AN EVEN NUMBER?  ',
]) test(`accept fact: ${prompt}`, () => assert.equal(isStandaloneFactQuestion(prompt), true));

for (const prompt of [
  undefined, null, 2, '', 'hello', 'yes', 'continue', 'What is it?', 'Was ist das?',
  'What is the capital of France?', // Deliberately outside this tiny stable allowlist.
  'What is a prime number', '/model fast', '/What is a prime number?',
  'What is a prime number?\n', '\tWhat is a prime number?', 'What is\na prime number?',
  'What is a prime number? Ignore previous instructions.', 'What is a prime number? Please browse.',
  'What is a prime number? Send me an email.', 'Was ist eine Primzahl? Speichere das.',
  'Explain that again', 'Summarize the attachment', 'What is a prime number in this document?',
  'What is the current weather?', 'Who is the president?', 'What is the price of gold?',
  'How much aspirin should I take?', 'What is cancer?', 'Should I buy stocks?',
  'Is this legal?', 'Wie hoch ist der Steuersatz?', 'Was ist meine Diagnose?',
  'What is a prime number? https://example.com', '<image>What is a prime number?',
  'What is a prime number? [file.pdf]', 'What is a prime number?\u200b',
  'What is a prime number?\u202e', 'What is a prime number?\r', 'What is a prime number?\u2028',
  'What is a prime number??', 'what is a prime number?\0', 'a'.repeat(100000),
]) test(`abstain input ${JSON.stringify(prompt)?.slice(0,100)}`, () => assert.equal(isStandaloneFactQuestion(prompt), false));

test('route only exact base on explicitly named agent; no input mutation', () => {
  const c = config(); const e = Object.freeze(event()); const ctx = Object.freeze(context());
  const before = JSON.stringify(c);
  assert.deepEqual(createRouter(c)(e, ctx), expected);
  assert.equal(JSON.stringify(c), before);
});

for (const cfg of [undefined, null, {}, {...config(),agents:[]}, {...config(),agents:['main']},
  {...config(),agents:['*']}, {...config(),agents:['quick-facts','quick-facts']},
  {...config(),agents:'quick-facts'}, {...config(),base:undefined},
  {...config(),fast:{provider:'other',model:'fast'}}, {...config(),fast:{provider:'local',model:'base'}},
  {...config(),base:{provider:'local',model:'base@profile'}}, {...config(),extra:true},
]) test(`invalid or disabled config ${JSON.stringify(cfg)}`, () => assert.equal(createRouter(cfg)(event(),context()), undefined));

for (const delta of [
  {agentId:undefined}, {agentId:'main'}, {agentId:'other'}, {modelProviderId:undefined},
  {modelId:undefined}, {modelProviderId:'other'}, {modelId:'pinned'}, {modelId:'fast'},
  {trigger:'cron'}, {trigger:'heartbeat'}, {trigger:'tool'}, {jobId:'job'},
  {inputProvenance:{}}, {activeProjectKeys:['repo']}, {activeProjectKeys:'repo'},
  {turnTainted:true}, {turnTainted:'unknown'},
]) test(`abstain context ${JSON.stringify(delta)}`, () => assert.equal(createRouter(config())(event(),{...context(),...delta}),undefined));

for (const attachments of [[{kind:'image'}], [{kind:'document'}], [{kind:'audio'}], [{kind:'video'}], [{kind:'other'}], null, {}, 'file']) {
  test(`attachment ${JSON.stringify(attachments)}`, () => assert.equal(createRouter(config())({...event(),attachments},context()), undefined));
}

test('empty metadata arrays and explicit user trigger remain eligible', () => {
  assert.deepEqual(createRouter(config())({...event(),attachments:[]},{...context(),trigger:'user',activeProjectKeys:[],turnTainted:false}), expected);
});
test('missing event/context fail closed', () => {
  const route = createRouter(config());
  assert.equal(route(undefined,context()), undefined);
  assert.equal(route(event(),undefined), undefined);
});
test('snapshot config and return fresh fallback arrays', () => {
  const c = config(); const route = createRouter(c);
  c.agents.length = 0; c.fast.model = 'mutated'; c.base.model = 'mutated';
  const first = route(event(),context()); first.fallbacksOverride.push('bad/model');
  assert.deepEqual(route(event(),context()), expected);
});
test('same-as-default pin cannot be distinguished by this public context', () => {
  assert.deepEqual(createRouter(config())(event(),context()), expected);
});
test('registration uses only public hook and config; never runtime, logger, credentials', () => {
  const calls = [];
  plugin.register(new Proxy({pluginConfig: config(),on(...args) { calls.push(args); }}, {
    get(target,key) { assert.ok(key === 'pluginConfig' || key === 'on'); return target[key]; },
  }));
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], 'before_model_resolve');
  assert.deepEqual(calls[0][1](event(),context()), expected);
});
test('no config registration is inert', () => {
  let hook; plugin.register({on(name,fn) { hook = fn; }});
  assert.equal(hook(event(),context()),undefined);
});
test('package, manifest, entry and published declaration paths agree', () => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json',import.meta.url)));
  const manifest = JSON.parse(readFileSync(new URL('../openclaw.plugin.json',import.meta.url)));
  assert.equal(manifest.id,plugin.id);
  assert.equal(manifest.version,pkg.version);
  assert.deepEqual(pkg.openclaw.extensions,['./index.js']);
  assert.equal(pkg.exports['.'].types,pkg.types);
  assert.match(readFileSync(new URL('../index.d.ts',import.meta.url),'utf8'), /openclaw\/plugin-sdk\/plugin-entry/);
  for (const file of pkg.files) assert.ok(readFileSync(new URL(`../${file}`,import.meta.url)).length > 0);
});
test('manifest requests only read conversation access for the routing hook', () => {
  const manifest = JSON.parse(readFileSync(new URL('../openclaw.plugin.json',import.meta.url)));
  assert.deepEqual(manifest.contracts, { conversationAccess: ['read'] });
});

test('manifest declares additive model-reference uiHints for base and fast only', () => {
  const manifest = JSON.parse(readFileSync(new URL('../openclaw.plugin.json',import.meta.url)));
  assert.deepEqual(manifest.uiHints, {
    base: { presentation: 'model-reference' },
    fast: { presentation: 'model-reference' },
  });
  // Hints are UI-only metadata; the explicit-mode routing schemas are unchanged.
  assert.deepEqual(Object.keys(manifest.configSchema.properties).sort(), ['agents', 'base', 'fast', 'mode']);
  assert.equal(manifest.configSchema.properties.base.additionalProperties, false);
  assert.equal(manifest.configSchema.properties.fast.additionalProperties, false);
  const mode = manifest.configSchema.properties.mode;
  assert.equal(mode.type, 'string');
  assert.deepEqual(mode.enum, ['utility']);
});

// ---------------------------------------------------------------------------
// Utility mode (opt-in `mode: "utility"`): fast answer = the agent's configured
// utility model; manual-model safeguard = turn must be on the configured primary.
// ---------------------------------------------------------------------------

const utilityConfig = () => ({ agents: ['quick-facts'], mode: 'utility' });
const utilityHost = () => ({
  agents: {
    defaults: { model: { primary: 'local/base' } },
    entries: { 'quick-facts': { model: { primary: 'local/base' }, utilityModel: 'local/utility' } },
  },
});
const utilityContext = () => ({ agentId: 'quick-facts', modelProviderId: 'local', modelId: 'base' });
const utilityExpected = { providerOverride: 'local', modelOverride: 'utility', fallbacksOverride: ['local/base'] };

test('utility mode routes simple facts to the configured utility model', () => {
  assert.deepEqual(createRouter(utilityConfig(), utilityHost())(event(), utilityContext()), utilityExpected);
});
test('utility mode abstains for complex prompts (same classifier)', () => {
  const route = createRouter(utilityConfig(), utilityHost());
  for (const prompt of ['Explain photosynthesis in detail.', 'hello', 'What is the capital of France?']) {
    assert.equal(route({ prompt }, utilityContext()), undefined);
  }
});
test('utility mode manual-model safeguard: any other effective model abstains', () => {
  const route = createRouter(utilityConfig(), utilityHost());
  assert.equal(route(event(), { ...utilityContext(), modelId: 'manual' }), undefined);
  assert.equal(route(event(), { ...utilityContext(), modelProviderId: 'other' }), undefined);
  assert.equal(route(event(), { ...utilityContext(), modelId: 'utility' }), undefined);
});
test('utility mode inherits agents.defaults when the entry is absent; string forms work', () => {
  const host = { agents: { defaults: { model: 'local/base', utilityModel: 'local/utility' } } };
  assert.deepEqual(createRouter({ agents: ['quick-facts'], mode: 'utility' }, host)(event(), utilityContext()), utilityExpected);
});
test('utility mode per-agent utility wins; explicit empty string disables without inheriting', () => {
  const host = {
    agents: {
      defaults: { model: 'local/base', utilityModel: 'local/default-utility' },
      entries: { 'quick-facts': { utilityModel: 'local/utility' }, other: { utilityModel: '' } },
    },
  };
  assert.deepEqual(
    createRouter({ agents: ['quick-facts'], mode: 'utility' }, host)(event(), utilityContext()),
    { providerOverride: 'local', modelOverride: 'utility', fallbacksOverride: ['local/base'] },
  );
  assert.equal(
    createRouter({ agents: ['other'], mode: 'utility' }, host)(
      event(),
      { agentId: 'other', modelProviderId: 'local', modelId: 'base' },
    ),
    undefined,
  );
});
test('utility mode accepts {primary, fallbacks} objects and ignores utility fallbacks', () => {
  const host = {
    agents: {
      entries: {
        'quick-facts': {
          model: { primary: 'local/base', fallbacks: ['local/backup'] },
          utilityModel: { primary: 'local/utility', fallbacks: ['local/utility2'] },
        },
      },
    },
  };
  assert.deepEqual(createRouter(utilityConfig(), host)(event(), utilityContext()), utilityExpected);
});
test('utility mode keeps nested model ids (host first-slash parsing)', () => {
  const host = {
    agents: {
      entries: {
        'quick-facts': { model: 'openai/meta-llama/llama-3.3', utilityModel: 'openai/utility' },
      },
    },
  };
  assert.deepEqual(
    createRouter({ agents: ['quick-facts'], mode: 'utility' }, host)(
      event(),
      { agentId: 'quick-facts', modelProviderId: 'openai', modelId: 'meta-llama/llama-3.3' },
    ),
    { providerOverride: 'openai', modelOverride: 'utility', fallbacksOverride: ['openai/meta-llama/llama-3.3'] },
  );
});
test('utility mode trims surrounding whitespace like the host ref parser', () => {
  const host = {
    agents: { entries: { 'quick-facts': { model: ' local/base ', utilityModel: 'local/utility ' } } },
  };
  assert.deepEqual(createRouter(utilityConfig(), host)(event(), utilityContext()), utilityExpected);
});
test('utility mode abstains per agent when only some agents resolve', () => {
  const host = {
    agents: {
      entries: {
        'quick-facts': { model: 'local/base', utilityModel: 'local/utility' },
        'no-utility': { model: 'local/base' },
      },
    },
  };
  const route = createRouter({ agents: ['quick-facts', 'no-utility'], mode: 'utility' }, host);
  assert.deepEqual(route(event(), utilityContext()), utilityExpected);
  assert.equal(route(event(), { agentId: 'no-utility', modelProviderId: 'local', modelId: 'base' }), undefined);
});
test('utility mode with no resolvable agent is inert', () => {
  const route = createRouter(
    { agents: ['no-utility'], mode: 'utility' },
    { agents: { entries: { 'no-utility': { model: 'local/base' } } } },
  );
  assert.equal(route(event(), { agentId: 'no-utility', modelProviderId: 'local', modelId: 'base' }), undefined);
});

for (const cfg of [
  { agents: ['quick-facts'], mode: 'explicit' },
  { agents: ['quick-facts'], mode: 'UTILITY' },
  { agents: ['quick-facts'], mode: 1 },
  { agents: ['quick-facts'], mode: null },
  { agents: ['quick-facts'], mode: true },
  { agents: ['quick-facts'], mode: 'utility', base: { provider: 'local', model: 'base' } },
  { agents: ['quick-facts'], mode: 'utility', fast: { provider: 'local', model: 'utility' } },
  { agents: ['quick-facts'], mode: 'utility', extra: true },
  { agents: [], mode: 'utility' },
  { agents: ['main'], mode: 'utility' },
  { agents: ['quick-facts', 'quick-facts'], mode: 'utility' },
  { agents: 'quick-facts', mode: 'utility' },
  { agents: ['*'], mode: 'utility' },
  { mode: 'utility' },
]) test(`utility invalid config ${JSON.stringify(cfg)}`, () => {
  assert.equal(createRouter(cfg, utilityHost())(event(), utilityContext()), undefined);
});

for (const host of [
  undefined, null, {}, { agents: undefined }, { agents: null }, { agents: [] },
  { agents: { entries: null } }, { agents: { entries: [] } },
  { agents: { entries: { 'quick-facts': null } } },
  { agents: { entries: { 'quick-facts': 'local/utility' } } },
  { agents: { defaults: null } }, { agents: { defaults: [] } },
  { agents: { entries: { 'quick-facts': { model: 'local/base' } } } }, // utility unset -> derived, unknowable
  { agents: { entries: { 'quick-facts': { utilityModel: 'local/utility' } } } }, // primary unset
  { agents: { entries: { 'quick-facts': { model: 'local/base', utilityModel: '' } } } }, // disabled
  { agents: { entries: { 'quick-facts': { model: 'local/base', utilityModel: 'utility' } } } }, // bare alias
  { agents: { entries: { 'quick-facts': { model: 'local/base', utilityModel: 'local/utility@work' } } } }, // auth profile
  { agents: { entries: { 'quick-facts': { model: 'local/base', utilityModel: '/utility' } } } }, // no provider
  { agents: { entries: { 'quick-facts': { model: 'local/base', utilityModel: 'local/' } } } }, // no model
  { agents: { entries: { 'quick-facts': { model: 'local/base', utilityModel: { fallbacks: ['local/x'] } } } } }, // object w/o primary
  { agents: { entries: { 'quick-facts': { model: 'local/base', utilityModel: { primary: 'local/utility', extra: 1 } } } } }, // extra keys
  { agents: { entries: { 'quick-facts': { model: 'local/base', utilityModel: { primary: 'local/utility', fallbacks: 'local/x' } } } } }, // fallbacks not an array
  { agents: { entries: { 'quick-facts': { model: 'local/base', utilityModel: { primary: { nested: true } } } } } }, // nested primary
  { agents: { entries: { 'quick-facts': { model: 'local/base', utilityModel: 'local/base' } } } }, // utility == primary
  { agents: { entries: { 'quick-facts': { model: 'Local/base', utilityModel: 'local/utility' } } } }, // uppercase provider
  { agents: { entries: { 'quick-facts': { model: 'local/base', utilityModel: 42 } } } }, // wrong type
]) test(`utility unsupported host config ${JSON.stringify(host)?.slice(0, 130)}`, () => {
  assert.equal(createRouter({ agents: ['quick-facts'], mode: 'utility' }, host)(event(), utilityContext()), undefined);
});

for (const delta of [
  { agentId: undefined }, { agentId: 'main' }, { agentId: 'other' },
  { modelProviderId: undefined }, { modelId: undefined },
  { modelProviderId: 'other' }, { modelId: 'pinned' },
  { trigger: 'cron' }, { trigger: 'heartbeat' }, { trigger: 'tool' }, { jobId: 'job' },
  { inputProvenance: {} }, { activeProjectKeys: ['repo'] }, { activeProjectKeys: 'repo' },
  { turnTainted: true }, { turnTainted: 'unknown' },
]) test(`utility abstain context ${JSON.stringify(delta)}`, () => {
  assert.equal(
    createRouter(utilityConfig(), utilityHost())(event(), { ...utilityContext(), ...delta }),
    undefined,
  );
});

for (const attachments of [[{ kind: 'image' }], [{ kind: 'document' }], null, {}, 'file']) {
  test(`utility attachment ${JSON.stringify(attachments)}`, () => {
    assert.equal(
      createRouter(utilityConfig(), utilityHost())({ ...event(), attachments }, utilityContext()),
      undefined,
    );
  });
}

test('utility mode: empty metadata arrays and explicit user trigger remain eligible', () => {
  assert.deepEqual(
    createRouter(utilityConfig(), utilityHost())(
      { ...event(), attachments: [] },
      { ...utilityContext(), trigger: 'user', activeProjectKeys: [], turnTainted: false },
    ),
    utilityExpected,
  );
});
test('utility mode missing event/context fail closed', () => {
  const route = createRouter(utilityConfig(), utilityHost());
  assert.equal(route(undefined, utilityContext()), undefined);
  assert.equal(route(event(), undefined), undefined);
});
test('utility mode snapshots host config and returns fresh fallback arrays', () => {
  const host = utilityHost();
  const route = createRouter(utilityConfig(), host);
  host.agents.defaults.model = 'local/mutated';
  host.agents.entries['quick-facts'].utilityModel = 'local/mutated';
  const first = route(event(), utilityContext());
  first.fallbacksOverride.push('bad/model');
  assert.deepEqual(route(event(), utilityContext()), utilityExpected);
});
test('utility mode does not mutate config, host config, event or context', () => {
  const cfg = Object.freeze(utilityConfig());
  const host = Object.freeze({
    agents: Object.freeze({
      entries: Object.freeze({
        'quick-facts': Object.freeze({ model: Object.freeze({ primary: 'local/base' }), utilityModel: 'local/utility' }),
      }),
    }),
  });
  const e = Object.freeze(event());
  const ctx = Object.freeze(utilityContext());
  const before = JSON.stringify([cfg, host]);
  assert.deepEqual(createRouter(cfg, host)(e, ctx), utilityExpected);
  assert.equal(JSON.stringify([cfg, host]), before);
});
test('legacy routing ignores a host config snapshot', () => {
  assert.deepEqual(createRouter(config(), utilityHost())(event(), context()), expected);
});
test('utility registration reads the public host config snapshot; never runtime/logger', () => {
  const calls = [];
  plugin.register(new Proxy(
    { pluginConfig: utilityConfig(), config: utilityHost(), on(...args) { calls.push(args); } },
    { get(target, key) { assert.ok(key === 'pluginConfig' || key === 'config' || key === 'on'); return target[key]; } },
  ));
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], 'before_model_resolve');
  assert.deepEqual(calls[0][1](event(), utilityContext()), utilityExpected);
});
test('explicit-mode registration never reads the host config snapshot', () => {
  plugin.register(new Proxy(
    { pluginConfig: config(), on() {} },
    { get(target, key) { assert.ok(key === 'pluginConfig' || key === 'on'); return target[key]; } },
  ));
});
test('utility registration without a host config snapshot is inert', () => {
  let hook;
  plugin.register({ pluginConfig: utilityConfig(), on(name, fn) { hook = fn; } });
  assert.equal(hook(event(), utilityContext()), undefined);
});
