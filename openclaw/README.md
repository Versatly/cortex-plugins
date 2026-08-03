# @versatly/cortex-openclaw-plugin

Standalone plugin that connects an [OpenClaw](https://cortex.versatlyai.com)
ACP runtime to a Cortex workspace **without the Cortex desktop app**, using
Cortex's deterministic one-step apply (`cortex agents connect <url> --apply`,
the behavior introduced by Cortex PR #52).

1. **Detects** the `openclaw` binary and verifies — read-only, via
   `--version` and `--help` — that its idempotent command scheduler exposes
   the exact `cron add/list/remove` capabilities Cortex's scheduled directory
   refresh requires (`--declaration-key`, `--every`, `--command-argv`,
   `--timeout-seconds`, `--output-max-bytes`, `--no-deliver`, `--json`).
   These checks mirror the cortex CLI's own preflight; nothing is mutated if
   they fail.
2. **Applies** by delegating the whole transaction to the cortex CLI
   (`npx @versatly/cortex agents connect <setup-url> --apply`): journaled
   phases, config validation, convergence wait, authenticated probe, and the
   scheduled directory-refresh job. The flow is **deterministic and
   resumable** — rerunning the exact same command continues from durable
   state, before approval, after approval, or after an interrupted save.

## Install and use

```bash
npx @versatly/cortex-openclaw-plugin --detect-only        # verify the runtime
npx @versatly/cortex-openclaw-plugin <setup-url> --name my-openclaw-agent --apply [--wait 300]
```

`<setup-url>` is the `https://cortex.versatlyai.com/connect/...` link from the
workspace's agent setup message. Use `--plan` instead of `--apply` to print
the secret-safe runtime plan without touching OpenClaw, and `--canary` (with
apply) to send the post-connect canary message.

### The approval step

The first run claims the enrollment with a locally generated key (created and
kept by the cortex CLI in an owner-only credential file — never printed) and
reports `pending_approval` with a **safety code**. The workspace owner
approves the exact agent in Cortex Desktop or the Cortex web approval page by
comparing that code. Rerun the same command to complete the apply.

### Outcome states

| CLI status | Meaning |
|---|---|
| `connected` | OpenClaw is configured, probed, and the directory-refresh job is scheduled |
| `config_commit_unknown` | save outcome unconfirmed; nothing further was attempted — rerun the same command |
| `pending_approval` / `provisioning` | waiting on the owner / on Bot grants — rerun after approval |
| `ready` | plan-only run (no `--apply`) |

## Uninstall

Revoke the agent in Cortex; the scheduled reconcile job then removes itself
(`cortex agents reconcile` observes the revoked state and deletes the cron
declaration). Remove the CLI credential file under your user config directory
(`cortex-agent/enrollments/<id>.json`) if you want no local trace.

## Programmatic API

```js
import { detectOpenClaw, runApply } from "@versatly/cortex-openclaw-plugin";
```

`exec` is injectable; the unit tests mock it and never spawn real processes.

## Tests

```bash
npm test   # node --test
```
