# Verification — 2026-12-10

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
