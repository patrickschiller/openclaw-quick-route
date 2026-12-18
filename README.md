# Quick Route

**A local model router for OpenClaw.** Ask a short question in English or German,
get an answer from your configured utility model. Ask a follow-up that depends
on context, request a tool or start a more involved task, and Quick Route leaves
the selected model in place. Each message gets its own decision.

Quick Route 1.0 classifies the **kind of task**, not a list of supported facts.
It makes no network requests and starts no second model call to classify a turn.
It does not change your model picker, send its own replies or train on chats.

## Quick start

1. Install [Quick Route on ClawHub](https://clawhub.ai/patrickschiller/plugins/openclaw-quick-route)
   on OpenClaw **2026.12.15 or later**. Review the conversation-read capability
   and the `/quickroute` command, then enable the plugin.
2. In your OpenClaw agent settings, choose a **primary** and a different,
   explicit **utility model**. Use two models you trust with the **entire
   conversation**, not just the current question. Check inherited settings
   before enabling the plugin on a shared Gateway.
3. In an ordinary chat, select the agent default, not a pinned alternative.
   **Start with `/quickroute shadow`**. Ask the questions below, then check
   `/quickroute status`. Shadow makes recommendations without changing a model.
4. Send `/quickroute auto` to apply the recommendations. Check the actual
   assistant answer's provider and model. The session badge, title generation,
   timing and model-change notices are not evidence of which model answered.

**Deutsch:** Wähle das Standardmodell des Agenten und hinterlege ein eigenes
Utility-Modell. Teste zuerst mit `/quickroute shadow`, stelle eine Frage und
prüfe `/quickroute status`. Mit `/quickroute auto` schaltest du den Wechsel ein.
`/quickroute off` stoppt ihn in diesem Chat. Projektchats sind separat geschützt.

### Try it in one chat

| Input | Auto recommendation | Why |
| --- | --- | --- |
| Längster Fluss der Welt? | Utility | Standalone fact, no named topic needed |
| Und wie lang ist er? | Selected | Needs the previous answer |
| Was ist die Hauptstadt von Frankreich? | Utility | Standalone lookup |
| Was bedeutet API? | Utility | Definition |
| Wie viel ist 17 mal 6? | Utility | One arithmetic operation |
| Convert 4 km to meters. | Utility | Compatible units |
| Translate to German: Good morning. | Utility | Text is provided |
| Formuliere höflicher: Bitte schick mir die Rechnung. | Utility | One inline rewrite |
| Übersetze diesen Satz ins Englische. | Selected | No text to translate |
| Compare the two rivers and cite sources. | Selected | Analysis and research |
| Wie ist das Wetter in Stuttgart? | Selected | Needs current information |
| Prüfe das Repository und behebe den Fehler. | Selected | Project work and tools |

These are examples, not an exhaustive list. Routing says nothing about whether
an answer is correct. Even a short factual question can have a disputed answer.

## Models and upgrade

The model picker and agent config remain the source of truth. Example only;
**merge** into the existing configuration and substitute real model IDs:

```json
{
  "agents": {
    "entries": {
      "main": {
        "model": { "primary": "provider/primary-model" },
        "utilityModel": "provider/utility-model"
      }
    }
  },
  "plugins": {
    "entries": {
      "quick-route": { "enabled": true }
    }
  }
}
```

- Agent values override `agents.defaults.model` and `agents.defaults.utilityModel`.
  A global utility opts in **every inheriting agent**. An explicit empty utility
  string disables routing for that agent. No implicit utility is guessed.
- Use concrete `provider/model` references, or `{ "primary": "provider/model" }`
  with optional `fallbacks`. Missing, identical, alias-only or unsupported pairs
  keep the selection. Normal chats can use different providers. Changing the
  configured model pair is picked up on eligible turns via the host's current
  configuration API. Older hook-only adapters use their registration snapshot.
- From **0.4.x**, the default remains **auto** but the set of eligible inputs is
  broader. Review trust boundaries before upgrading. No new plugin config fields
  are needed; modes are chat commands. From 0.3.x or older, remove the previous
  `base`, `fast`, `mode` and `agents` plugin settings and configure the host models.
- A different manually selected model is always left alone. To use a particular
  strong model as the primary, configure it on the agent instead of pinning it
  in an individual chat. The hook cannot distinguish a same-as-default pin from
  a default selection. The host may also skip the hook on locked turns.

## Controls

Use these commands in an established, authenticated chat. Commands are handled
by the plugin, not by a model. The Gateway requires chat write access
(`operator.write`, or authorized owner on a channel without Gateway scopes).
Only an owner or `operator.admin` can set agent defaults or grant project access.

| Command | Effect |
| --- | --- |
| `/quickroute` or `/quickroute status` | Effective mode, last recommendation, reason, score where available, recent local counts |
| `/quickroute shadow` | Keep the current model and fallbacks. Record a recommendation, not a second answer. |
| `/quickroute auto` | Apply an eligible utility recommendation on this chat's next turns |
| `/quickroute off` | Do not route or classify in this chat |
| `/quickroute reset` | Remove this chat's preference and temporary project grant |
| `/quickroute agent shadow` | Set the current agent's default to shadow; `auto`, `off` and `reset` work too |
| `/quickroute project on` | Grant temporary access for the last eligible project in this chat |
| `/quickroute project off` | Revoke this chat's project grant |

A chat preference wins over an agent default, then the built-in default
(`auto`). Agent defaults are **not access controls**: disable the plugin or
remove the utility setting to stop routing for everyone. Shadow logs fixed
decision labels, not text. The counts measure recommendations, not saved
tokens, cost or verified model responses. A host-skipped hook has no new
decision to report. For example, `model-override` means the effective model
differs from the primary; `model-pair` means no usable pair; `uncertain`,
`context`, `complex` and `guarded` mean the classifier abstained.

### Projects are protected by default

A Git-initialized agent home is treated as an ordinary workspace only when the
resolved home, turn directory and the single local project key agree exactly.
An actual project is not automatically sent to a different model.

1. In a single project, use two model IDs on **the same provider**. Check their
   endpoints, retention terms, workspace access and tool privileges. A provider
   ID alone does not ensure the same service or privacy policy.
2. Ask a standalone question on the configured primary. If status shows
   `project-consent`, the project was protected and is eligible for a grant.
3. **Only if the utility can receive the entire chat and project context**, an
   admin can issue `/quickroute project on`. Try shadow before using auto.
4. Revoke with `/quickroute project off`. The grant is in memory only, bound
   to this chat, workspace, project identity and model pair. Changing any
   of those invalidates the match. A restart, reload, eviction, 30 minutes
   of inactivity, or turning the chat off clears the grant.

A grant does not turn off other safeguards. Several active project identities,
unknown or malformed project metadata, failed workspace resolution and
cross-provider project requests do not qualify. The plugin cannot fix context
the host did not report. Never grant access to a model you would not use
directly in that project.

## How routing works

1. Reject non-user turns, jobs, reported attachments, provenance-bearing and
   tainted turns. Check identity and read only explicit mode preferences.
   A missing chat identity or failed preference lookup on the supported
   Gateway leaves the selected model untouched.
2. Bound and normalize the current input. Screen for mixed instructions,
   context references, sensitive topics, tool work, current information,
   links, markup and control characters. Parse arithmetic, well-defined unit
   conversions, and short inline translations/rewrites locally.
3. For open-ended fact and definition questions, encode English and German
   words into a shared set of roles. Unseen names become subject slots.
   Compare weighted role sequences and adjacent role pairs against a small
   synthetic intent model using cosine similarity. Require both a minimum
   score and a margin over negative examples. Scores are similarity indicators,
   **not** calibrated probabilities. No embeddings service, downloaded model
   weights, remote classifier or learned user profile is involved.
4. Verify the effective model, configuration and workspace. In shadow, return
   **no override**. In auto, return a per-turn provider/model selection and
   only the configured primary as the recovery option. OpenClaw owns retries
   and decides when a failure can fall back. All other turns retain the host's
   original fallbacks. There is no guarantee of lower cost or latency.

Unknown-trigger connectors only get a narrower subset of complete standalone
questions. The normal user path is not a catalogue of specific questions.
The classifier is deliberately conservative, not a general language model:
long or compound requests, implicit payloads and unusual phrasing may stay
on the selected model. Use **off** where any incorrect switch is unacceptable.

## Data handling and limitations

- The public [model hook](https://docs.openclaw.ai/plugins/hooks/prompt-and-session#prompt-and-model-hooks)
  gets the current prompt, optional attachment metadata and runtime context.
  It cannot read a full transcript at that phase or prove independence from
  earlier messages. Adapter metadata can be incomplete. Do not mix multiple
  model-routing hooks without testing how field-level overrides combine.
- **OpenClaw can send assembled history, system instructions, files and project
  context to the utility model.** Quick Route does not split, isolate or sanitize
  that request. It does not remove tools. Classifier guards are not a security
  boundary or a prompt-injection defense. Review both providers and host logging.
- The plugin does not retain prompts, completions or credentials. Explicit
  chat and agent **mode names** persist in OpenClaw's plugin-scoped keyed store
  under hashed scope identifiers. Reset removes the corresponding preference.
  These hashes are pseudonymous, not a guarantee of anonymity.
- Recent counts, reason codes and project fingerprints are process-local,
  bounded to 256 chats and expire on access after 30 minutes idle. Shadow
  log entries have fixed tags, target, reason and optional intent/score only.
  Host logs, command messages and their retention remain under host control.
- There is **no automatic online training**. To improve decisions, reproduce
  a misroute with synthetic examples rather than sharing a private transcript.

## Development and verification

Node 24.16+ (24.x) or 26.1+, Git, npm and an installed OpenClaw host. No
runtime npm dependencies besides the host. In a trusted checkout:

```sh
npm test
npm run pack:check
npm run test:gateway -- /path/to/openclaw.mjs
npm pack --ignore-scripts
npm run test:package -- ./patrickschiller-openclaw-quick-route-1.0.0.tgz /path/to/openclaw.mjs
```

Both opt-in Gateway checks use a synthetic loopback provider, temporary
profiles and disposable credentials. They install **trusted local code** with
conversation-read consent in those profiles. Do not run them on unknown
packages. The package check exercises the supplied archive unchanged, compares
run IDs, assistant models and unique provider receipts, and verifies mode,
project and manual-selection behavior. See the [verification record](https://github.com/patrickschiller/openclaw-quick-route/blob/main/VERIFICATION.md).

## Disable or uninstall

Reset any saved preferences you no longer want before uninstalling. In
OpenClaw, disable Quick Route for all agents or review the uninstall dry run:

```sh
openclaw plugins disable quick-route
openclaw plugins uninstall quick-route --dry-run
openclaw plugins uninstall quick-route --keep-files
```

Let running turns finish and verify subsequent turns after the host reloads.
