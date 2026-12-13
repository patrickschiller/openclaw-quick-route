# Quick Route

Quick Route sends narrowly defined German and English fact questions to the
agent’s OpenClaw utility model. It applies to every eligible agent, including
`main`. It does not change the default model for other turns.

## Install and activate

Use OpenClaw 2026.12.9 or later and a supported Node version. Review the
requested **read access to conversation content** when installing from
[ClawHub](https://clawhub.ai/patrickschiller/plugins/openclaw-quick-route).
OpenClaw needs this consent to make the current question available to the
routing hook. Enable Quick Route in the plugin settings. **Enabling the plugin
with a global utility model opts in all agents that inherit it.**

Set the primary and utility model in OpenClaw, not in Quick Route. For example,
merge these settings into your existing config (replace the example model IDs):

```json
{
  "agents": {
    "defaults": {
      "model": { "primary": "provider/primary-model" },
      "utilityModel": "provider/utility-model"
    }
  },
  "plugins": {
    "entries": {
      "quick-route": { "enabled": true }
    }
  }
}
```

An agent inherits the defaults unless its entry overrides `model` or
`utilityModel` under `agents.entries.<agentId>`. To limit routing to specific
agents, leave the global utility unset and set an explicit utility on those
agents. An explicitly empty utility string disables routing for that agent.
Both models must be distinct, concrete `provider/model` references (or
objects with `primary` and optional `fallbacks`). Bare aliases, implicit
utility selection, and unsupported or missing configurations do not route.
The utility model may use a different provider. Quick Route does not set
the thinking level.

### Upgrade from 0.3.x

Before upgrading, remove `plugins.entries.quick-route.config` (or replace it
with an empty object). The old `base`, `fast`, `mode`, and `agents` keys are
no longer accepted. Move your model choice to the OpenClaw agent settings.
Check which agents inherit a global utility before enabling the new version.

### Verify in your chat

Start a regular turn on the configured primary and ask **Wie schnell ist das
Licht?** Check the actual per-turn model in the conversation history or at the
provider. A faster response or a session model badge alone is not proof.
Then check that an unlisted question or a different selected model stays on
its normal model. Repeat on each channel and runtime you intend to use.

## Which questions route?

The prompt must exactly match a small, fixed bilingual allowlist of fact
questions after case folding and trimming outer ASCII spaces. Examples:

- `Wie schnell ist das Licht?` / `What is the speed of light?`
- `Wie viele Sekunden hat eine Minute?`
- `Was ist eine Primzahl?` / `What is a prime number?`

See `classifier.js` for the full list. Even harmless questions not on the
list, such as `Wie groß ist die Erde?`, are not routed. Quick Route also
abstains for reported attachments, active projects, job/provenance metadata,
tainted inputs and known non-user triggers, and when the effective model
does not match the configured primary.

### Recovery

For routed turns the hook replaces the turn’s fallback list with the
configured primary only. Unrouted turns keep the original fallback policy.
OpenClaw decides whether a failure can fall back; Quick Route never starts
a retry loop or changes persistent agent or session settings.

## Explicit model choice and hook limits

The public hook receives a prompt, optional attachment metadata, and effective
model IDs. It does **not** expose whether those IDs came from a default, session
pin, UI selection, inline directive, or override, nor a public selection-source
priority contract. Quick Route never infers this from private session stores.

- A different effective pair is always left alone.
- A pin selecting the **same pair as the primary** is indistinguishable to this plugin
  from the default, if the hook is invoked. It may therefore route that turn.
- The inspected host skips this hook when its internal `modelSelectionLocked` is
  true. This protects those host-locked paths; the field is not exposed here and
  the plugin cannot guarantee that every explicit-selection path sets it.
- No claim is made that Quick Route outranks or yields correctly to every other
  routing plugin. Host hook merging chooses first defined fields separately by
  priority; another plugin can produce a mixed model/provider/fallback result.
  **Do not combine it with other model-routing hooks unless you have verified how their results combine.**

No transcript is available in this hook phase. A standalone-looking question may
still have hidden history, system instructions, attachments omitted by an adapter,
or external context. The plugin cannot prove context independence or absence of
all media. The inspected embedded adapter builds attachment metadata from images;
other media depend on the caller. Strict template matching rejects wrapper text
rather than stripping it, so some channels may never route. This is intentional.
A missing trigger is accepted for ordinary host paths; all reported non-user
triggers abstain. These limitations apply to every eligible agent, including `main`.

## Threat and privacy model

- Classifier/router perform only bounded local checks. No network, filesystem,
  storage, telemetry, timers, environment reads, credential access, or prompt/call
  logging. No prompt, conversation, result, or call counter is retained.
- Native plugins execute inside the Gateway and are not a security sandbox.
  Review the package before granting conversation access. Hook consent may expose
  the current prompt to the callback. There is no per-agent host isolation claim.
- **The host still sends its assembled conversation, not just the short question,
  to the utility model.** It may use a different provider. Review both models,
  their endpoints, and their retention and onward-routing policies.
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
negative/adversarial inputs, exact selection guards, agent inheritance, attachments,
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

To stop routing for all agents, disable the plugin and let the host apply config.
To disable or uninstall from the CLI:

```sh
openclaw plugins disable quick-route
openclaw plugins uninstall quick-route --dry-run
openclaw plugins uninstall quick-route --keep-files
```

Review the uninstall dry run first; preserve unrelated config and the source
checkout. The plugin has no data store or credentials to clean up. Existing
in-flight turns may already hold a route; verify subsequent turns after reload.
