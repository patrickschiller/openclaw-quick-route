// Release acceptance for a TRUSTED tgz supplied by the maintainer. Never use
// it for arbitrary packages: plugin code runs inside the local Node process.
// Uses only a fresh local profile and synthetic provider; no remote Git calls.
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
assert.ok(process.argv[2]?.endsWith('.tgz'), 'pass a trusted Quick Route npm archive');
const archive = realpathSync(resolve(process.argv[2]));
const cli = process.argv[3] ? [process.execPath, realpathSync(process.argv[3])] : ['openclaw'];
using temp = mkdtempDisposableSync(join(tmpdir(), 'qr-accept-'));
const cwd = realpathSync(temp.path);
const workspace = join(cwd, 'home-workspace');
const project = join(cwd, 'synthetic-project');
const env = {
  HOME: join(cwd, 'home'), PATH: process.env.PATH, TMPDIR: join(cwd, 'tmp'),
  OPENCLAW_STATE_DIR: join(cwd, 'state'), OPENCLAW_CONFIG_PATH: join(cwd, 'config.json'),
  OPENCLAW_DISABLE_BONJOUR: '1', npm_config_offline: 'true',
};
for (const path of [env.HOME, env.TMPDIR]) mkdirSync(path, { mode: 0o700 });
const opts = { cwd, env, timeout: 120_000 };
const oc = (...args) => exec(cli[0], [...cli.slice(1), ...args], opts);
for (const path of [workspace, project]) await exec('git', ['init', '-q', path], opts);
await exec('git', ['-C', project, 'remote', 'add', 'origin', 'https://example.org/demo/project.git'], opts);

const host = '127.0.0.1';
const receipts = new Map();
const provider = createServer(async (req, res) => {
  if (req.method !== 'POST' || req.url !== '/v1/chat/completions') return res.writeHead(404).end();
  const body = [];
  for await (const chunk of req) body.push(chunk);
  const { model, stream } = JSON.parse(Buffer.concat(body));
  const content = randomUUID();
  receipts.set(content, model);
  const message = { role: 'assistant', content };
  const common = { model, id: 'chatcmpl-' + content, created: Math.floor(Date.now() / 1000) };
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

async function listen(server) {
  server.listen(0, host);
  await once(server, 'listening');
  return server.address().port;
}
const portProbe = createServer();
const port = await listen(portProbe);
const providerPort = await listen(provider);
portProbe.close();
const url = 'ws://' + host + ':' + port;
env.OPENCLAW_GATEWAY_PORT = String(port);
const call = async (method, params, admin = false) => JSON.parse((await oc(
  'gateway', 'call', '--expect-url', url, ...(admin ? ['--admin'] : []),
  '--timeout', '75000', '--json', method, '--params', JSON.stringify(params),
)).stdout);
const main = 'agent:main:dashboard:' + randomUUID();
const repo = 'agent:repo:dashboard:' + randomUUID();
const question = 'Längster Fluss der Welt?';

async function send(sessionKey, message, expected, admin = false) {
  const { runId } = await call('chat.send', { sessionKey, message, idempotencyKey: randomUUID() }, admin);
  assert.ok(runId);
  const status = await call('agent.wait', { runId, timeoutMs: 65_000 });
  assert.equal(status.status, 'ok', message);
  const { messages } = await call('chat.history', { sessionKey, limit: 16 });
  const replyText = m => typeof m.content === 'string' ? m.content : m.content.map(p => p.text).join('').trim();
  if (expected instanceof RegExp) {
    const answer = messages.findLast(m => m.role === 'assistant' && m.model !== 'delivery-mirror');
    assert.equal(answer?.model, 'gateway-injected', message);
    assert.match(replyText(answer), expected, message + ' → ' + replyText(answer));
    console.log('OK command:', message, String(expected));
    return;
  }
  const answer = messages.findLast(m => m.role === 'assistant' && m.provider === 'proof' &&
    m.__openclaw?.runId === runId);
  assert.equal(answer?.model, expected, message);
  assert.equal(receipts.get(replyText(answer)), expected, message);
  receipts.delete(replyText(answer));
  console.log('OK receipt:', sessionKey.split(':')[1], message, '→', expected);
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
      entries: { main: { workspace }, repo: { workspace: project } },
    },
    models: { catalogRefresh: { enabled: false }, providers: { proof: {
      baseUrl: 'http://' + host + ':' + providerPort + '/v1', apiKey: 'fixture-only',
      api: 'openai-completions', models: ['primary', 'fast', 'manual'].map(id =>
        ({ id, name: id, input: ['text'], contextWindow: 128000, maxTokens: 4096 })),
    } } },
  };
  writeFileSync(env.OPENCLAW_CONFIG_PATH, JSON.stringify(config), { mode: 0o600 });
  await oc('plugins', 'install', '--force', '--accept-capabilities', archive);
  gateway = spawn(cli[0], [...cli.slice(1), 'gateway', 'run', '--bind', 'loopback', '--port',
    String(port)], { cwd, env, stdio: 'ignore' });
  const deadline = Date.now() + 90_000;
  while (true) {
    assert.equal(gateway.exitCode, null, 'scratch Gateway closed');
    assert.ok(Date.now() < deadline, 'scratch Gateway startup timed out');
    if (await fetch('http://' + host + ':' + port + '/readyz',
      { signal: AbortSignal.timeout(1500) }).then(r => r.ok).catch(() => false)) break;
    await delay(500);
  }
  await send(main, question, 'fast');
  await send(main, 'Und wie lang ist er?', 'primary');
  await send(main, 'Was bedeutet API?', 'fast');
  await send(main, '/quickroute shadow', /Effective here: shadow/);
  await send(main, question, 'primary');
  await send(main, '/quickroute status', /would choose utility/);
  await send(main, '/quickroute auto', /Effective here: auto/);
  await send(main, 'Translate into German: Good morning.', 'fast');
  await send(main, '/quickroute off', /Effective here: off/);
  await send(main, 'Was ist die Hauptstadt von Frankreich?', 'primary');
  await send(main, '/quickroute reset', /Effective here: auto/);
  await send(main, 'Formuliere höflicher: Bitte schick mir die Rechnung.', 'fast');
  await send(main, 'Wie ist das Wetter in Stuttgart?', 'primary');
  await send(main, 'Was ist die Hauptstadt von Frankreich?', 'fast');
  await call('sessions.patch', { key: main, model: 'proof/manual' });
  await send(main, question, 'manual');

  await send(repo, question, 'primary');
  await send(repo, '/quickroute status', /project-consent/);
  await send(repo, '/quickroute project on', /requires an owner/);
  await send(repo, '/quickroute project on', /granted/, true);
  await send(repo, question, 'fast');
  await send(repo, 'Prüfe das Repository und behebe den Fehler.', 'primary');
  await send(repo, '/quickroute project off', /revoked/);
  await send(repo, question, 'primary');
} finally {
  if (gateway?.pid && gateway.exitCode === null && gateway.signalCode === null) {
    const stopped = once(gateway, 'exit');
    gateway.kill('SIGTERM');
    await stopped;
  }
  provider.close();
  provider.closeAllConnections();
}
