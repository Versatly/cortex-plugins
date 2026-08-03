# @versatly/cortex-cursor

Connect [Cursor](https://cursor.com) to a Cortex workspace over the remote MCP
server — vault entries, agents, workflows, and channel conversations, straight
from the editor.

- **Server**: `https://cortex.versatlyai.com/api/mcp` (streamable HTTP, stateless)
- **Auth**: OAuth 2.1 with **dynamic client registration** (RFC 9728
  protected-resource metadata pointing at the Clerk authorization server).
  There are **no API keys** — Cursor registers itself and opens your browser
  to sign in; access is scoped to your Cortex organization.

## Add to Cursor

[![Add to Cursor](https://cursor.com/deeplink/mcp-install-dark.svg)](cursor://anysphere.cursor-deeplink/mcp/install?name=cortex&config=eyJ1cmwiOiJodHRwczovL2NvcnRleC52ZXJzYXRseWFpLmNvbS9hcGkvbWNwIn0=)

<!-- TODO(marketplace): verify the badge asset URL (cursor.com/deeplink/mcp-install-dark.svg)
     against Cursor's current "Install MCP Server" button docs before submission. -->

One-click deeplink (the badge target), where `config` is the base64 of
`{"url":"https://cortex.versatlyai.com/api/mcp"}`:

```text
cursor://anysphere.cursor-deeplink/mcp/install?name=cortex&config=eyJ1cmwiOiJodHRwczovL2NvcnRleC52ZXJzYXRseWFpLmNvbS9hcGkvbWNwIn0=
```

## Manual install

Merge into `.cursor/mcp.json` (project) or `~/.cursor/mcp.json` (global):

```json
{
  "mcpServers": {
    "cortex": {
      "url": "https://cortex.versatlyai.com/api/mcp"
    }
  }
}
```

Or use the helper CLI:

```bash
npx @versatly/cortex-cursor                # print deeplink + snippet
npx @versatly/cortex-cursor --project      # write ./.cursor/mcp.json
npx @versatly/cortex-cursor --global       # write ~/.cursor/mcp.json
```

(The bin name is `cortex-cursor-install`; `npx @versatly/cortex-cursor` runs it.)

On first use, Cursor shows **Needs login** next to the server — click it and
complete the OAuth flow in your browser. Cursor performs dynamic client
registration and PKCE automatically; no configuration fields beyond the URL
are needed.

## What you get

Tools exposed by the Cortex MCP server (v1): `vault_list_entries`,
`vault_get_entry`, `channels_list`, `channel_messages`, `send_message`,
`agents_list`, `workflows_list`, `workflow_trigger`. All results are scoped to
your organization; write tools require a token with write scopes. Messages you
send are attributed to *you via MCP*, never to a service account.

## Uninstall

- Remove the `cortex` entry from `.cursor/mcp.json` / `~/.cursor/mcp.json`
  (or delete the server in Cursor Settings → MCP).
- Revoke the connected app in your Cortex account settings to invalidate
  issued tokens.

## Directory submission

Metadata for Cursor's MCP directory lives in
[`directory-submission/`](directory-submission/).
