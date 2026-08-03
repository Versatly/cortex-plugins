# @versatly/cortex-hermes-plugin

Standalone plugin that connects a [Hermes](https://cortex.versatlyai.com)
agent runtime to a Cortex workspace **without the Cortex desktop app**:

1. **Detects** the Hermes installation — `hermes-acp` on PATH or in the
   canonical virtualenv layouts (`<root>/hermes-agent/{venv,.venv}/bin` on
   POSIX, `...\Scripts` on Windows), the effective Hermes root (`~/.hermes`,
   `%LOCALAPPDATA%\hermes`, or `HERMES_HOME`), and named profiles under
   `<root>/profiles/`. The rules mirror Cortex Desktop's discovery exactly.
2. **Enrolls** a dedicated agent identity headlessly through the `cortex` CLI
   (`npx @versatly/cortex agents register` flow; this plugin invokes
   `cortex agents connect <setup-url>`). The key pair is generated locally by
   the CLI and stored in an owner-only credential file — it is never printed,
   uploaded, or copied by this plugin.
3. **Configures** the gateway: writes `cortex-gateway.env` into the selected
   profile home with the settings a Hermes agent needs to reach the Buzz
   relay.

## Install and use

```bash
npx @versatly/cortex-hermes-plugin --detect-only        # inspect discovery
npx @versatly/cortex-hermes-plugin <setup-url> --name my-hermes-agent [--profile ocean] [--wait 300]
```

`<setup-url>` is the `https://cortex.versatlyai.com/connect/...` link from the
workspace's agent setup message.

### The approval step

Enrollment is **owner-approved**. After the claim is submitted, the command
prints a `pending_approval` status with the agent's public key and a short
**safety code**. The workspace owner opens Cortex Desktop (or the Cortex web
approval page), compares the safety code, and approves the exact agent.
Rerun the same command afterwards — enrollment is deterministic and safely
resumable at every stage.

## What gets written

`<profile-home>/cortex-gateway.env` (owner-only, `0600` on POSIX):

| Setting | Source |
|---|---|
| `HERMES_HOME` | selected profile home (same setting Cortex Desktop pins for a discovered profile) |
| `CORTEX_API_URL` | Cortex control plane (`https://cortex.versatlyai.com`) |
| `CORTEX_ENROLLMENT_ID` | `installation_id` from the ready config |
| `CORTEX_AGENT_CREDENTIAL_FILE` | path to the cortex CLI's owner-only key file (the key itself is never copied) |
| `CORTEX_RELAY_URL` | `relay.websocket_url` from the ready config (`cortex-agent-runtime-v2`) |
| `CORTEX_RELAY_HTTP_URL` | `relay.http_url` |
| `CORTEX_COMMUNITY_ID` | `relay.community_id` |
| `CORTEX_RESPOND_TO` / `CORTEX_OWNER_PUBKEY` | included when present in the ready config |

Legacy `BUZZ_*` / `CORTEX_APP_URL` names remain read-compatible in the cortex
CLI but are not written by this plugin.

> Note: Hermes documents its own gateway enrollment command as experimental,
> and Cortex does not yet ship the Team Gateway connector endpoints
> (`/relay/enroll`, `/relay/provision`, `/relay` WebSocket). Until it does,
> enrollment + this env file safely stage everything a Hermes agent needs;
> live Hermes messaging turns on when the connector lands — no re-enrollment
> required.

## Programmatic API

```js
import { detectHermes, runEnrollment, writeGatewayEnv } from "@versatly/cortex-hermes-plugin";
```

All side effects (process spawning, filesystem) are injectable, which is how
the unit tests run without a real Hermes or network.

## Uninstall

- Delete `cortex-gateway.env` from the profile home.
- Revoke the agent in Cortex (Desktop or web) — this invalidates the
  enrollment server-side.
- Remove the CLI credential file under your user config directory
  (`cortex-agent/enrollments/<id>.json`) if you want no local trace.

## Tests

```bash
npm test   # node --test — discovery against temp dirs, enrollment with mocked exec, env writing
```
