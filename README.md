# Quick Route

Quick Route sends narrowly defined German and English fact questions and simple calculations to the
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
the thinking level. On hosts that expose the current runtime configuration,
Quick Route uses the latest applied model settings on the next eligible turn.
Older hosts use the snapshot from plugin registration; reload Quick Route after
changing either model on those hosts.

### Upgrade from 0.4.0

No new settings are needed. OpenClaw can report a Git repository even for a
normal chat in the agent’s home workspace. Quick Route now accepts that case
only on user turns when OpenClaw’s resolved agent workspace, the turn's workspace
and its **only** local repository key agree exactly. If the host lacks a
workspace resolver, only an explicit absolute per-agent workspace qualifies.
A different or additional repository, a remote identity or a failed lookup
keeps the normal model. Quick Route does not run Git or inspect the session store.

### Upgrade from 0.3.x

Before upgrading, remove `plugins.entries.quick-route.config` (or replace it
with an empty object). The old `base`, `fast`, `mode`, and `agents` keys are
no longer accepted. Move your model choice to the OpenClaw agent settings.
Check which agents inherit a global utility before enabling the new version.

### Verify in your chat

In an ordinary chat on the configured primary, ask **Wie schnell ist das Licht?**
Then ask **Erkläre die Herleitung mit drei Rechenbeispielen.** In that same chat
ask **Wie groß ist die Erde?** Expect utility → primary → utility.
Check the model of the actual assistant answer or the provider's request.
The session badge, timing, title generation and model-change notifications
such as `delivery-mirror` are not evidence of which model answered.
Repeat on each channel and runtime you intend to use.

## Which questions route?

Quick Route matches the entire question, including the final question mark,
against bounded German and English patterns. Letter case and outer ASCII spaces
do not matter. Supported topics include selected facts, one arithmetic operation
on two non-negative integers (up to six digits each) and length or time conversions.
Examples:

- `Wie schnell ist das Licht?` / `What is the speed of light?`
- `Wie groß ist die Erde?` / `How big is the Moon?`
- `Wie weit ist der Mond von der Erde entfernt?`
- `Wie viel ist 17 mal 6?` / `What is 12 + 9?`
- `Wie viele Meter sind 3 Kilometer?` / `How many minutes are in 2 hours?`
- `Wie viele Sekunden hat eine Stunde?` / `How many seconds are in a day?`
- `Was ist eine Primzahl?` / `What is a prime number?`

See `classifier.js` for the full list. This is not a general short-text
classifier. Follow-ups such as `Und der Mond?`, requests for explanations,
and prompts with appended instructions stay on the selected model.
Quick Route also abstains for reported attachments, other projects, job/provenance metadata,
tainted inputs and known non-user triggers, and when the effective model
does not match the configured primary.

### Recovery

For routed turns the hook replaces the turn’s fallback list with the
configured primary only. Unrouted turns keep the original fallback policy.
OpenClaw decides whether a failure can fall back and how long to retry.
For example, rate limits may delay recovery by several minutes. Routing
selects a model, not a latency target. Quick Route never starts a retry loop
or changes persistent agent or session settings.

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

- The classifier and router perform local checks using OpenClaw's configuration
  and workspace APIs. The plugin does not make network or filesystem calls,
  load credentials or log prompts. It stores no conversation, result or call counter.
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

The unit tests use Node's built-in runner with synthetic inputs. For a separate
end-to-end package check on a trusted local checkout with Git, npm and OpenClaw:

```sh
npm run test:gateway
# Or pass the path to the host's JS entry:
npm run test:gateway -- /path/to/openclaw.mjs
```

This opt-in test packs the current checkout and accepts its declared capabilities
**only in a disposable profile**. It runs an isolated loopback Gateway with a
synthetic provider and no real model keys. It matches each dashboard answer's
run ID and unique provider receipt, including after a manual selection. It
does not measure model quality or latency.

The pack dry run checks the intended publish contents without publishing.
The [verification record](https://github.com/patrickschiller/openclaw-quick-route/blob/main/VERIFICATION.md)
documents the tested Gateway, embedded and Codex paths. The local fixtures
do not test a production provider or the App's user interface.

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
