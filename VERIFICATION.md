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

## Live configuration lookup (local fix candidate)

- A registration-level Node test keeps one hook registered while the host
  snapshot changes from a fallback-only utility to an explicit primary, then
  to a different utility provider, then to disabled. The hook changes its
  decision without re-registration and still respects manual model selection.
- An absent or failing runtime snapshot does not revive the initial utility
  choice. Hosts without the runtime config API still use the startup snapshot.
- 131 tests passed; the package dry run passed. This is a regression test for
  stale settings, not a successful live dashboard/Codex turn.

## 0.4.1 — Git-backed dashboard workspaces (local candidate)

- Node 26.12.1, OpenClaw 2026.12.10 (0f68edc). `npm test`: 156 passed.
  The nine files in the local archive matched the checkout byte for byte.
  Archive SHA-256: `b15bcf7307f1308d15045fd7f7fbf1a83641ea44c3ec27f5ea4dc29f71f3b60b`.
  ClawHub 0.27.0 Plugin Inspector on the unpacked archive, static check
  against the local 2026.12.10 installation: pass, 0 issues, 0 warnings.
- Reproduction with the previous 0.4.0 build including live config lookup:
  the same short question, agent and model settings routed to the utility
  model in a plain directory but stayed on the primary after initializing
  a Git repository there. A diagnostic hook in the isolated reproduction
  observed zero vs. one active repository. No project was selected by the user.
  The candidate accepts only a matching local home key on user turns.
- `npm run test:gateway` installed the packaged plugin in a disposable profile
  and sent real Gateway `chat.send` requests with dashboard session keys.
  A local synthetic provider generated a distinct receipt for every request.
  Seven checks matched the run ID, assistant model and receipt: five alternating
  turns on `main`, an agent with its own utility and implicit workspace, and
  a manually selected model. The latest status notice was not treated as an answer.
- In an additional failure-injection test on the embedded path during development,
  the host retried a persistent HTTP 429 on the utility model 15 times after
  the first failure, then successfully recovered on the primary. In this run
  the first and last 429 were about nine minutes apart. Retry timing is
  host- and provider-dependent, not a guarantee or a plugin setting.
- A separate isolated Gateway used the official Codex 2026.12.10 adapter and a
  synthetic local stdio app-server, with no embedded fallback. Checked both
  `turn/start` and the matching assistant reply. With 0.4.0 the light question
  used `gpt-6.2-sol` in the Git-backed workspace. With 0.4.1 these five
  consecutive turns in one new dashboard session used:
  1. “Wie schnell ist das Licht?” → `gpt-5.6-luna`.
  2. “Erkläre die Herleitung mit drei Rechenbeispielen.” → `gpt-6.2-sol`.
  3. “Wie groß ist die Erde?” → `gpt-5.6-luna`.
  4. “Und der Mond?” → `gpt-6.2-sol`.
  5. “WIe groß ist der Mond?” → `gpt-5.6-luna`.
- Same-chat upgrade check: installed the previous archive, asked the light
  question, stopped the scratch Gateway, installed the 0.4.1 archive in its
  place, started the same profile and asked the identical question under the
  original dashboard key. The two completed answers in that history were
  Sol → Luna, matching both Codex requests. The final clean comparison had
  seven successful turns including the separate five-turn series.

These are model-selection and package checks, not a deployment, a test of the
production provider, a browser or iPhone UI test, or a latency benchmark.

## 1.0.0 — Local intent routing (2026-12-18)

- Node 26.12.1: `npm test` passed **454/454**, including all pre-existing
  regression tests and 235 synthetic development examples. The latter are
  regression coverage, not an independent estimate of accuracy. On a
  separate exploratory set, 20/20 prompts marked for the selected model
  stayed there; 11/16 labelled utility took the shortcut. The other five
  stayed on the selected model, including compound or ambiguous requests.
- `npm pack --ignore-scripts`: 13 files; each unpacked file matched its
  source. Archive SHA-256:
  `d06044c0e85c735912dda62def381e286208b3c3bc0f2cf05ff4b42b99480203`.
  ClawHub 0.27.0 Plugin Inspector against OpenClaw 2026.12.15: both static
  and runtime validation passed with no breakages, warnings or issues.
  A TypeScript 6.0.3 strict NodeNext consumer compiled against the packaged
  entry and the host SDK with `skipLibCheck`.
- Isolated OpenClaw 2026.12.15 Gateway, synthetic loopback provider:
  all seven previous Gateway checks passed. The new `test:package` check
  installed this exact archive. **14** turns matched the run ID, assistant
  model and a unique provider receipt; **nine** command checks passed.
  These include shadow, auto, off, reset, manual override, project default,
  denied and authorized grants, project work and revocation.
- A separate injection rejected utility calls with HTTP 402
  (`insufficient_quota`). Two rejected requests were observed, then a
  matching primary receipt. OpenClaw owns retries; this count is not a
  guarantee or a plugin policy.
- Official Codex 2026.12.15 adapter with a synthetic local stdio app-server:
  the requested `turn/start` model and the corresponding assistant receipt
  agreed in one chat. “Längster Fluss der Welt?” → `gpt-5.6-luna`;
  “Und wie lang ist er?” → `gpt-6.2-sol`; “Was bedeutet API?” → Luna;
  a research comparison → Sol; an inline translation → Luna. With an
  explicit manual `gpt-6.3-astra` selection, the river question stayed
  on Astra. The manual selection required a mock account type for which
  the test runtime accepted the model.
- In a separate same-chat upgrade check, installed the verified 0.4.1
  GitHub release archive, asked the river question, stopped the scratch
  Gateway, installed 1.0.0 and asked it again with the original session
  key. Both the requests and the two answers in history showed Sol → Luna.

These tests cover packaging and routing, not live model output, real
account entitlements, browser or mobile UI behavior, cost or latency.
No production Gateway or real inference endpoint was used for these tests.
