# Quick Route

An **experimental external community plugin**, not an official OpenClaw component.
Zero runtime dependencies and no additional model call. Maintained by [Patrick Schiller](https://github.com/patrickschiller).

Quick Route sends a small allowlist of English and German fact questions to a
faster model on dedicated agents. **Installing or loading the plugin does not
make it operational.** Complete the opt-in below, then check which model actually
served a test turn.

## Install and activate routing

Use OpenClaw 2026.12.7 as the tested baseline for explicit routing, or 2026.12.9
for [Utility mode](#utility-mode-since-030), with a Node version supported by
your host and this package. Recheck routing on newer hosts.

1. **Prepare a dedicated facts agent.** Use a disposable agent such as
   `quick-facts`, with no tools, secrets, personal memory, projects, or important
   history. This release refuses the literal agent ID `main`; renaming your main
   workflow does not make it safe. The plugin does not create agents, configure
   providers, or handle credentials.
2. **Install the package.** If the ClawHub listing is available, use:

   ```sh
   openclaw plugins install clawhub:@patrickschiller/openclaw-quick-route
   ```

   For a reviewed local checkout, run `npm test` and `npm run pack:check`, then use
   `openclaw plugins install --link /absolute/path/to/openclaw-quick-route`.
   Packages declaring `contracts.conversationAccess: ["read"]` request read
   access in the OpenClaw capability review. Review the
   [privacy implications](#threat-and-privacy-model) before approving. The
   installer's permission review does not choose agents or models for you.
3. **Configure routing for your chosen agent.** On hosts supporting manifest
   consent, approving the declared read capability is sufficient; an
   explicitly denied hook remains denied. For packages without the declaration
   (including 0.3.1), a trusted operator can approve conversation access using
   `plugins.entries.quick-route.hooks.allowConversationAccess` separately.
   The examples show this compatibility setting; omit the `hooks` field if
   you already approved the declared capability. Merge the plugin entry into existing config;
   do not replace unrelated settings. If using `plugins.allow`, preserve it
   and include `quick-route` as required. Choose one mode:

   - **Utility:** use the [Utility example](#utility-mode-since-030). Both the
     configured primary and utility model must resolve to distinct concrete
     `provider/model` references. Do not set plugin `base` or `fast`. Quick Route
     does not set Thinking; see the [Thinking caveat](#thinking-in-utility-mode).
   - **Explicit Base/Fast:** leave `mode` unset. Set `base` to the agent's
     actual default provider/model pair and `fast` to a different configured
     model on the same provider. Replace the illustrative IDs below with
     resolved IDs, not aliases. See [config picker hints](#config-picker-hints-since-020)
     for hosts that support the ModelPicker and for manual entry.

   ```json
   {
     "plugins": {
       "entries": {
         "quick-route": {
           "enabled": true,
           "hooks": { "allowConversationAccess": true },
           "config": {
             "agents": ["quick-facts"],
             "base": { "provider": "local", "model": "your-base-model" },
             "fast": { "provider": "local", "model": "your-fast-model" }
           }
         }
       }
     }
   }
   ```

   Keep `agents: []` until ready to test, then list the dedicated agent's exact
   ID. Apply changes through the host's supported reload process.
   Run `openclaw plugins doctor` to check load issues; a healthy load is not
   evidence that any turn routed.

### Loaded but not routing?

Check that the host applied the configuration and permission, the exact agent
ID is listed, and the turn starts on the configured primary/base (clear any
different model pin). Check that both model references are valid for the
selected mode. Then try the exact fact question below in a fresh conversation
without attachments or project/job context. The host must invoke
`before_model_resolve` with effective model IDs; some channels, locked model
selections, or wrappers may cause the hook to be skipped or the router to
abstain. Missing consent or hook context is not a reason to bypass policy.

### Verify end to end in the App

On the target App, host build, and harness, select the dedicated agent and open
fresh, ordinary sessions using its default model. With routing enabled, send:

1. **Positive:** `Was ist eine Primzahl?` → expect the configured Utility/Fast model.
2. **Complex negative control:** `Erkläre mir anhand von drei Beispielen, warum Primzahlen für Kryptografie wichtig sind.`
   → expect the configured primary/Base model.

Check the actual provider/model used for **each turn** in trustworthy per-turn
host/provider diagnostics (including any attempted model and fallback), without
adding prompt logging. A model picker label, response text, or perceived
latency does not establish which model served the turn. If that path does not
expose trustworthy per-turn evidence, mark the App test **unverified**. The
recorded [integration tests](#development-and-verification) used an isolated
local runtime; they do not establish App support. Before relying on routing,
also test each intended channel/harness for unlisted agents, explicit model
choices, attachments, and provider fallback.

## Behavior (explicit mode)

All gates must pass:

1. Agent ID is explicitly listed (no wildcard or session-key inference).
2. Incoming `modelProviderId` and `modelId` exactly equal the configured base pair.
   Missing context, aliases, or another effective selection cause abstention.
3. Base and fast use the **same provider**, with different model IDs. Cross-provider
   routing is refused, not silently enabled. Use resolved IDs, not model aliases.
4. No reported attachment, project, job, provenance, taint, or known non-user trigger.
5. Prompt is a single line of at most 160 UTF-16 code units and matches a complete,
   fixed question template with a finite subject vocabulary.

Supported examples:

- `Wie schnell ist Licht?` / `What is the speed of light?`
- `What is the chemical symbol for oxygen?`
- `Was ist das chemische Symbol für Eisen?`
- `How many sides does a triangle have?`
- `Wie viele Sekunden hat eine Minute?`
- `What is a prime number?` / `Was ist eine Primzahl?`
- `What is photosynthesis?` / `Was ist Fotosynthese?`
- `Which planet is known as the red planet?`

See `classifier.js` for the entire allowlist. It is not a general complexity model.
Even many harmless facts abstain. Greetings, follow-ups, pronouns/references,
slash commands, actions/tools, code, markup, URLs, attachments, multiline text,
current events, advice, health/legal/financial questions, arbitrary definitions,
and added instructions do not match. Only outer ASCII spaces and letter case are
normalized. Unknown or invalid configuration is inert.

The plugin returns a per-run fast provider/model override. It never writes agent
or session defaults. It does not choose a model, call a provider, or answer itself.

### Recovery: intentionally base-only for routed turns

On a routed turn, Quick Route returns `fallbacksOverride: ["base-provider/base-model"]`.
This **replaces configured fallbacks on that turn**; it does not preserve or append
other backups. Unrouted turns return `undefined` and leave all host policy alone.
If retaining a multi-model backup chain on routed turns is required, do not enable
this MVP.

In the inspected host, a hook-owned fallback chain is selected before candidate
preparation, and subsequent candidates bypass model-routing hooks. Thus an eligible
fast-model failure can recover on the original base without rerouting it to fast.
This is host-mediated recovery, not an unconditional retry guarantee: cancellation,
authorization/policy denials, terminal/delivered output, unavailable base, and errors
the host classifies as non-fallbackable may stop the turn. No retry loop, failure
cache, or session state is maintained by this plugin. Test your provider’s fallback behavior before deployment.

## Utility mode (since 0.3.0)

Utility mode was verified on OpenClaw 2026.12.9. The 2026.12.7 baseline applies to explicit routing; use 2026.12.9 or later for utility mode.

An opt-in alternative to the explicit `base`/`fast` pair. Set `"mode": "utility"`
and omit `base`/`fast`:

```json
{
  "plugins": {
    "entries": {
      "quick-route": {
        "enabled": true,
        "hooks": { "allowConversationAccess": true },
        "config": { "agents": ["quick-facts"], "mode": "utility" }
      }
    }
  }
}
```

Eligible fact questions then route to each agent's **already-configured utility
model** instead of a plugin-declared pair:

1. The fast target resolves from the host config snapshot at registration:
   `agents.entries.<agent>.utilityModel`, else `agents.defaults.utilityModel`.
2. The turn must currently run on that agent's **configured primary model**
   (`agents.entries.<agent>.model`, else `agents.defaults.model`). A manually
   pinned or otherwise different effective model is always left alone; a pin
   selecting the same pair as the configured primary is indistinguishable from
   the default, as in explicit mode.
3. Only unambiguous `provider/model` forms are supported: a plain string, or
   `{ "primary": "provider/model", "fallbacks": [...] }` where the utility
   `fallbacks` are ignored and recovery returns to the configured primary.
   Unset (host-derived), empty string (explicitly disabled), bare aliases,
   `@profile` suffixes, objects without a string `primary`, unknown object
   keys, and `utility == primary` each disable routing for that agent
   (fail closed). If no listed agent resolves, the router stays fully inert.
   Unlike explicit mode, the utility model may live on another provider; the
   host's utility configuration is authoritative.
4. Every other gate is identical to explicit mode: explicit agent list,
   user-only trigger, no job/provenance/taint/project/attachment, and the same
   small fact-question classifier. No additional model call is added.

### Thinking in Utility mode

To use low reasoning on the utility model without changing the primary model's
default, set the utility model's per-agent thinking default. For example, merge
this into the test agent's existing configuration:

```json
{
  "agents": {
    "entries": {
      "quick-facts": {
        "utilityModel": "provider/fast-model",
        "models": { "provider/fast-model": { "params": { "thinking": "low" } } }
      }
    }
  }
}
```

Replace `provider/fast-model` with a configured model that supports `low`.
OpenClaw owns reasoning resolution: inline, session, and agent-wide thinking
settings take precedence. Quick Route does not modify any of them.

The plugin reads only the `agents` model fields from the public `api.config`
snapshot handed to it at registration. It reads no credentials, runtime state,
or session stores, and it never writes configuration. Host model-config changes
require a plugin reload to take effect. Legacy configs without `mode` behave
exactly as before. `mode` accepts only `"utility"`; any other value (including
`"explicit"`) disables the plugin.

## Config picker hints (since 0.2.0)

The manifest carries additive UI hints:

```json
{
  "uiHints": {
    "base": { "presentation": "model-reference" },
    "fast": { "presentation": "model-reference" }
  }
}
```

- A **supporting host build** (a core release with `model-reference` config-UI
  support; not included in OpenClaw 2026.12.7) renders the existing
  ModelPicker for `base` and `fast` instead of raw object fields. Each picker
  selection saves the atomic `{provider, model}` pair in one config write.
- On **older hosts** the hint is ignored during manifest normalization and the
  fields fall back to plain objects: enter `provider` and `model` **manually**,
  exactly as in 0.1.0. Installation, registration, and routing are unaffected.
- The hints only affect presentation; they do not configure an agent, grant
  consent, or change routing.

## Explicit model choice and hook limits

The public hook receives a prompt, optional attachment metadata, and effective
model IDs. It does **not** expose whether those IDs came from a default, session
pin, UI selection, inline directive, or override, nor a public selection-source
priority contract. Quick Route never infers this from private session stores.

- A different effective pair is always left alone.
- A pin selecting the **same pair as base** is indistinguishable to this plugin
  from the default, if the hook is invoked. It may therefore route that turn.
- The inspected host skips this hook when its internal `modelSelectionLocked` is
  true. This protects those host-locked paths; the field is not exposed here and
  the plugin cannot guarantee that every explicit-selection path sets it.
- No claim is made that Quick Route outranks or yields correctly to every other
  routing plugin. Host hook merging chooses first defined fields separately by
  priority; another plugin can produce a mixed model/provider/fallback result.
  **Do not combine it with other model-routing hooks on these agents.**

No transcript is available in this hook phase. A standalone-looking question may
still have hidden history, system instructions, attachments omitted by an adapter,
or external context. The plugin cannot prove context independence or absence of
all media. The inspected embedded adapter builds attachment metadata from images;
other media depend on the caller. Strict template matching rejects wrapper text
rather than stripping it, so some channels may never route. This is intentional.
A missing trigger is accepted for ordinary host paths; all reported non-user
triggers abstain. These limitations are why safety comes from a dedicated scope,
not from a claim of perfect classification.

## Threat and privacy model

- Classifier/router perform only bounded local checks. No network, filesystem,
  storage, telemetry, timers, environment reads, credential access, or prompt/call
  logging. No prompt, conversation, result, or call counter is retained.
- Native plugins execute inside the Gateway and are not a security sandbox.
  Review the package before granting conversation access. Hook consent may expose
  prompts from other agents to the callback, even though it immediately abstains
  outside the list. There is no per-agent host isolation claim.
- **The host still sends its assembled conversation, not just the short question,
  to the fast model.** Same provider ID reduces accidental provider changes but
  does not guarantee local processing, equal retention, the same endpoint, or no
  onward routing by an aggregator. Review both models and provider configuration.
- Existing host logging, storage, billing, fallbacks and provider policies remain
  host concerns. A cheap model can still produce wrong facts or invoke tools the
  host exposes. This plugin does not remove tools or sanitize the conversation.
- Whole-string allowlisting and bounded input avoid broad short-text heuristics
  and unbounded regex behavior; they are not a prompt-injection defense or a
  guarantee that a fact is safe in every context.

## OpenClaw integration

Quick Route uses the public [before_model_resolve hook](https://docs.openclaw.ai/plugins/hooks/prompt-and-session#prompt-and-model-hooks). It does not patch OpenClaw or change the configured default model.

## Development and verification

```sh
npm test
npm run pack:check
```

Tests use Node's built-in runner and synthetic data only: bilingual positives,
negative/adversarial inputs, exact selection guards, agent scope, attachments,
config validation and snapshots, fresh results, public registration, and package
metadata. They do not simulate actual provider success/failure or assert that a
mock is runtime validation. There is no performance/cost/quality benchmark yet.

The pack dry run checks the intended publish contents without publishing.
The [verification record](https://github.com/patrickschiller/openclaw-quick-route/blob/main/VERIFICATION.md)
documents embedded explicit routing and fallback on OpenClaw 2026.12.7 and
Utility routing on 2026.12.9 using synthetic loopback providers. The Utility
fixture captured the actual request model and reasoning level for simple,
complex, and explicitly pinned turns. That evidence covers the tested local
paths, not the App, Apple Watch, all providers, or newer host builds.

## Disable / uninstall

Fastest configuration rollback: set `agents` to `[]` and let the host apply config.
To disable the plugin entirely:

```sh
openclaw plugins disable quick-route
openclaw plugins uninstall quick-route --dry-run
openclaw plugins uninstall quick-route --keep-files
```

Review the uninstall dry run first; preserve unrelated config and the source
checkout. The plugin has no data store or credentials to clean up. Existing
in-flight turns may already hold a route; verify subsequent turns after reload.
