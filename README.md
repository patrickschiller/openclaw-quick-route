# Quick Route

An **experimental external community plugin**, not an official OpenClaw component.
Zero runtime dependencies and no additional model call. Maintained by [Patrick Schiller](https://github.com/patrickschiller).

Quick Route offers a deliberately tiny English/German fact-question router for
**explicitly named, dedicated, low-risk agents**. It is **not intended for your main
workflow**, coding agent, autonomous assistant, or sensitive conversations. The
literal agent ID `main` is refused; another name does not make a main workflow safe.
Missing/empty `agents` means no routing, even if the plugin is enabled.

## Behavior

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

## Installation and setup

Start with OpenClaw 2026.12.7 and the Node version required by your host. Validate newer releases and each channel before enabling routing.

1. Review the files and run `npm test` and `npm run pack:check` (no install needed).
2. Create/select a dedicated disposable facts agent with no secrets, tools,
   personal memory, projects, or important session history. Configure and verify
   its actual base and fast models with the same provider. This plugin does not
   create agents, configure providers, or handle credentials.
3. Install from ClawHub once the listing is available:

   ```sh
   openclaw plugins install clawhub:@patrickschiller/openclaw-quick-route
   ```

   For local development, use `openclaw plugins install --link /absolute/path/to/openclaw-quick-route`.

4. **Merge**, do not replace, this illustrative plugin entry into existing
   OpenClaw config. Replace the model placeholders with actual resolved IDs.
   If `plugins.allow` is already used, preserve it and add `quick-route` as needed.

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

   Conversation-hook consent is required by the inspected host. Missing permission
   is not a reason to bypass policy. Leave `agents: []` until validation is ready.
   Follow the host's supported reload process and inspect `openclaw plugins doctor`.

5. In isolated runtime validation, check positive EN/DE questions, all abstentions,
   unlisted agents, explicit model choices (including same-base), missing hook
   context, attachment channels, and a fast failure followed by the base. Verify
   routing from host diagnostics without introducing prompt logging. Test each
   harness/channel you plan to use; not all runtimes expose the same hook metadata.

Do not copy this example onto your normal main-agent setup.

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
- **No routing or `configSchema` change**: the hints are UI-only metadata.
  The plugin still registers only `before_model_resolve`, and the validated
  config shape is byte-identical to 0.1.0.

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

The pack dry run checks the intended publish contents without publishing. See [verification](https://github.com/patrickschiller/openclaw-quick-route/blob/main/VERIFICATION.md) in the source repository for integration coverage.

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
