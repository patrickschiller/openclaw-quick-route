# Verification — 2026-12-11 (0.2.0)

Additive change over 0.1.0: manifest `uiHints.base`/`uiHints.fast` with
`presentation: "model-reference"`; version bumps only. `routing.js`,
`classifier.js`, and the `configSchema` are byte-identical to 0.1.0.

- Node 26.15.0: `npm test` passed (103 tests, including the new uiHints
  assertion).
- `npm pack --ignore-scripts`: `@patrickschiller/openclaw-quick-route@0.2.0`,
  eight files, 8.3 kB packed. sha256
  `2a7f982289b60387b9c08126b6b7277a64cb8e789cdf37c64b33a3766b2e5ace`.
  ClawHub Plugin Inspector (clawhub 0.27.0, offline) on the unpacked package:
  PASS, 0 breakages, 0 warnings, no findings.
- OpenClaw 2026.12.7 (717efdc), isolated disposable state/config with a
  synthetic loopback provider: installed the exact archive via `npm-pack:`
  (host required `--force` after source review). Runtime inspection showed
  v0.2.0 loaded with `before_model_resolve`. Real embedded agent turns checked
  the provider-request model and the reply: DE/EN facts routed to fast,
  complex/unlisted/explicit cases used base/base and the explicit model,
  and an injected HTTP 429 on fast recovered on base (host retried fast 16
  times before failover; the 0.1.0 harness failed over after 3 — recovery
  boundary identical, retry count is host-timing-dependent).
- On this older host the `model-reference` presentation is stripped during
  manifest normalization (only `phone-number` survives): no picker, `base`/`fast`
  stay plain objects for manual entry. A supporting host build with
  `model-reference` config-UI support is required for the ModelPicker; until
  then, configure manually. No live supporting-core run was possible in this
  session (worktree not built; read-only); the picker contract was verified
  against the read-only core source instead.

# Verification — 2026-12-10 (0.1.0)

- Node 26.12.1: `npm test` passed (102 tests).
- `npm pack --ignore-scripts`: eight files, no runtime dependencies. ClawHub's
  plugin inspector passed on the unpacked package with no findings.
- TypeScript 6.0.3 resolved the packed declaration and the OpenClaw 2026.12.7 SDK
  export in a strict NodeNext consumer check with `skipLibCheck`.
- OpenClaw 2026.12.7 (717efdc): installed the archive via `npm-pack:` with explicit
  capability consent in isolated state. Runtime inspection showed
  `before_model_resolve`. The real embedded agent command used only a synthetic
  loopback OpenAI-compatible provider. Neither the live Gateway nor an external
  model provider was used.

| Input | Effective model |
| --- | --- |
| `Wie schnell ist Licht?` on the opted-in agent | Fast |
| Complex comparison on the opted-in agent | Base |
| `Was ist eine Primzahl?` on the unlisted agent | Base |
| `Was ist eine Primzahl?` with a different explicit model | Explicit model |
| `What is a prime number?` with injected HTTP 429 on fast | Base after host retries fast; fallback reported |

These checks cover the tested version and embedded path. They do not measure
speed, cost, or accuracy, and do not certify every channel, external harness,
model pin, or provider. See the README for the same-as-base pin limitation.

## 0.3.0 utility mode (local test candidate)

OpenClaw 2026.12.9 (1ffc7c2), isolated local agent runtime, dedicated `quick`
agent, and a synthetic loopback OpenAI-compatible provider. Plugin loaded from
the source checkout. The fixture recorded each completion request's model and
`reasoning_effort`, not just the model reported in the assistant response.
The utility model had per-agent `thinking: low`; the primary had `high`.

- “Was ist eine Primzahl?”: one request, `fast` / `low`.
- “Erkläre mir anhand von drei Beispielen, warum Primzahlen für Kryptografie wichtig sind.”: one request, `base` / `high`.
- Same simple question with explicit CLI model `proof/manual`: one request, `manual` / `medium`.

This proves the local agent path, not Apple Watch latency or behavior on every
model provider. No live configuration changed.

## 0.3.2 — installation consent

- OpenClaw 2026.12.10 (0f68edc), Node 26.15.0, isolated state/config. Tested
  the locally packed 0.3.2 archive, not the published 0.3.1 archive.
- With no capability consent the noninteractive install refused the archive.
  With explicit acceptance it installed, and runtime inspection reported
  `before_model_resolve` with no explicit `hooks.allowConversationAccess` override.
- The install left the plugin's routing config empty: consent and hook
  registration alone do not pick an agent or establish a routed turn.
  No interactive UI, live Gateway configuration, or App turn was tested here.
- `npm test`: 183 passed. Package dry run: 9 files.

## 0.4.0 — utility-only (local candidate)

- OpenClaw 2026.12.10 (0f68edc), isolated embedded runtime with a
  synthetic loopback provider, loading the plugin from the source checkout.
  The plugin was enabled with conversation-read consent and no plugin
  routing config. Both agents inherited the configured default utility.
- Observed provider requests and matching replies: `main` + “Wie schnell
  ist das Licht?” → utility; `quick` + “Was ist eine Primzahl?” → utility;
  `main` + “Wie groß ist die Erde?” → primary.
- `npm test`: 129 passed. `npm run pack:check`: 9 files.
- This verifies the embedded path only. No dashboard/Codex turn or
  production gateway change was part of this test.
