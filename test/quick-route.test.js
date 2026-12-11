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
test('manifest declares additive model-reference uiHints for base and fast only', () => {
  const manifest = JSON.parse(readFileSync(new URL('../openclaw.plugin.json',import.meta.url)));
  assert.deepEqual(manifest.uiHints, {
    base: { presentation: 'model-reference' },
    fast: { presentation: 'model-reference' },
  });
  // Hints are UI-only metadata; the routing configSchema itself is unchanged.
  assert.deepEqual(Object.keys(manifest.configSchema.properties).sort(), ['agents', 'base', 'fast']);
  assert.equal(manifest.configSchema.properties.base.additionalProperties, false);
  assert.equal(manifest.configSchema.properties.fast.additionalProperties, false);
});
