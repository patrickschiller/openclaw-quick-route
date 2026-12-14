// Opt-in integration test. Only run from a trusted checkout: the scratch
// Gateway installs this project's own npm pack with conversation-read consent.
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdirSync, mkdtempDisposableSync, realpathSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';

const exec = promisify(execFile);
const root = resolve(import.meta.dirname, '..');
const cli = process.argv[2] ? [process.execPath, resolve(process.argv[2])] : ['openclaw'];
using scratch = mkdtempDisposableSync(join(tmpdir(), 'quick-route-'));
const dir = realpathSync(scratch.path);
const workspace = join(dir, 'workspace');
const host = '127.0.0.1';
const env = {
  PATH: process.env.PATH, HOME: join(dir, 'home'), TMPDIR: join(dir, 'tmp'),
  OPENCLAW_STATE_DIR: join(dir, 'state'), OPENCLAW_CONFIG_PATH: join(dir, 'config.json'),
  OPENCLAW_DISABLE_BONJOUR: '1', npm_config_offline: 'true',
};
for (const path of [env.HOME, env.TMPDIR, workspace]) mkdirSync(path, { mode: 0o700 });
const opts = { cwd: dir, env, timeout: 120_000 };
const oc = (...args) => exec(cli[0], [...cli.slice(1), ...args], opts);
await exec('git', ['init', '-q', workspace], opts);
await exec('git', ['init', '-q', join(workspace, 'quick')], opts);
const pack = await exec('npm', ['pack', '--json', '--ignore-scripts', '--pack-destination', dir],
  { ...opts, cwd: root });
const [archive] = JSON.parse(pack.stdout);
assert.equal(archive.name, '@patrickschiller/openclaw-quick-route');

async function bind(server) {
  server.listen(0, host);
  await once(server, 'listening');
  return server.address().port;
}

// Model IDs alone cannot distinguish the user-facing turn from title creation
// or another background utility request. Echo a distinct receipt per completion.
const receipts = new Map();
const provider = createServer(async (req, res) => {
  if (req.method !== 'POST' || req.url !== '/v1/chat/completions') return res.writeHead(404).end();
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const { model, stream } = JSON.parse(Buffer.concat(chunks));
  const receipt = randomUUID();
  receipts.set(receipt, model);
  const message = { role: 'assistant', content: receipt };
  const common = { id: 'chatcmpl-' + receipt, model, created: Math.floor(Date.now() / 1000) };
  if (!stream) {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ ...common, object: 'chat.completion',
      choices: [{ index: 0, message, finish_reason: 'stop' }] }));
  }
  res.writeHead(200, { 'Content-Type': 'text/event-stream' });
  for (const [delta, finish_reason] of [[message, null], [{}, 'stop']]) {
    res.write('data: ' + JSON.stringify({ ...common, object: 'chat.completion.chunk',
      choices: [{ index: 0, delta, finish_reason }] }) + '\n\n');
  }
  res.end('data: [DONE]\n\n');
});

const portProbe = createServer();
const port = await bind(portProbe);
const providerPort = await bind(provider);
portProbe.close();
env.OPENCLAW_GATEWAY_PORT = String(port);
const url = 'ws://' + host + ':' + port;
const call = async (method, params) => JSON.parse((await oc(
  'gateway', 'call', '--expect-url', url, '--timeout', '75000',
  '--json', method, '--params', JSON.stringify(params),
)).stdout);

async function check(sessionKey, message, expected) {
  const { runId } = await call('chat.send', { sessionKey, message, idempotencyKey: randomUUID() });
  assert.ok(runId);
  const result = await call('agent.wait', { runId, timeoutMs: 65_000 });
  assert.equal(result.status, 'ok', result.error);
  const { messages } = await call('chat.history', { sessionKey, limit: 12 });
  const answer = messages.findLast(m => m.role === 'assistant' && m.provider === 'proof' &&
    m.__openclaw?.runId === runId);
  assert.equal(answer?.model, expected, message);
  assert.equal(receipts.get(answer.content.map(part => part.text).join('').trim()), expected, message);
  console.log('OK:', sessionKey.split(':')[1], message, '→', expected);
}

let gateway;
try {
  const config = {
    gateway: { mode: 'local', bind: 'loopback', port, auth: { mode: 'token', token: randomUUID() } },
    update: { checkOnStart: false, auto: { enabled: false } }, cron: { enabled: false },
    tools: { deny: ['*'] },
    agents: {
      ownership: 'explicit',
      defaults: { workspace, model: 'proof/primary', utilityModel: 'proof/fast',
        systemAgent: { agentId: 'main' }, skipBootstrap: true },
      entries: { main: { workspace }, quick: { utilityModel: 'proof/small' } },
    },
    models: { catalogRefresh: { enabled: false }, providers: { proof: {
      baseUrl: 'http://' + host + ':' + providerPort + '/v1', apiKey: 'fixture-only',
      api: 'openai-completions', models: ['primary', 'fast', 'small', 'manual'].map(id =>
        ({ id, name: id, input: ['text'], contextWindow: 128000, maxTokens: 4096 })),
    } } },
  };
  writeFileSync(env.OPENCLAW_CONFIG_PATH, JSON.stringify(config), { mode: 0o600 });
  await oc('plugins', 'install', '--force', '--accept-capabilities', join(dir, archive.filename));
  console.log('Testing', archive.filename, archive.shasum);
  gateway = spawn(cli[0], [...cli.slice(1), 'gateway', 'run', '--bind', 'loopback', '--port',
    String(port)], { cwd: dir, env, stdio: 'ignore' });
  const deadline = Date.now() + 90_000;
  for (;;) {
    assert.equal(gateway.exitCode, null, 'scratch Gateway exited during startup');
    assert.ok(Date.now() < deadline, 'scratch Gateway was not ready in 90s');
    const ready = await fetch('http://' + host + ':' + port + '/readyz',
      { signal: AbortSignal.timeout(1500) }).then(r => r.ok).catch(() => false);
    if (ready) break;
    await delay(500);
  }
  const key = 'agent:main:dashboard:' + randomUUID();
  await check(key, 'Wie schnell ist das Licht?', 'fast');
  await check(key, 'Erkläre die Herleitung mit drei Rechenbeispielen.', 'primary');
  await check(key, 'Wie groß ist die Erde?', 'fast');
  await check(key, 'Und der Mond?', 'primary');
  await check(key, 'Wie groß ist der Mond?', 'fast');
  await check('agent:quick:dashboard:' + randomUUID(), 'Wie viel ist 17 mal 6?', 'small');
  const patched = await call('sessions.patch', { key, model: 'proof/manual' });
  assert.equal(patched.ok, true);
  await check(key, 'Wie schnell ist das Licht?', 'manual');
} finally {
  if (gateway?.pid && gateway.exitCode === null && gateway.signalCode === null) {
    const stopped = once(gateway, 'exit');
    gateway.kill('SIGTERM');
    await stopped;
  }
  provider.close();
  provider.closeAllConnections();
}
