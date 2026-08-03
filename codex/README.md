# Cortex for Codex (OpenAI)

Connect the [Codex CLI](https://github.com/openai/codex) to a Cortex workspace
over the remote MCP server.

- **Server**: `https://cortex.versatlyai.com/api/mcp` (streamable HTTP, stateless)
- **Auth**: OAuth 2.1 with **dynamic client registration** (RFC 9728
  protected-resource metadata → Clerk authorization server). **No API keys.**

## Install (streamable HTTP, recommended)

```bash
codex mcp add cortex --url https://cortex.versatlyai.com/api/mcp
```

which is equivalent to this `~/.codex/config.toml` entry:

```toml
[mcp_servers.cortex]
url = "https://cortex.versatlyai.com/api/mcp"
```

Then complete the OAuth sign-in (Codex opens your browser):

```bash
codex mcp login cortex
```

> TODO(verify): some Codex releases gate HTTP MCP servers behind
> `experimental_use_rmcp_client = true` in `config.toml`, and flag/subcommand
> names have moved between releases (`codex mcp add ... --url`, `codex mcp
> login`). Verify against the Codex version current at submission time and
> trim this note.

## Install (stdio fallback)

If your Codex build only launches stdio MCP servers, use the bundled proxy
package [`@versatly/cortex-codex-proxy`](proxy/) — a thin stdio ⇄ streamable
HTTP bridge that handles the OAuth flow (discovery, dynamic client
registration, PKCE, token refresh) and stores tokens with owner-only file
permissions:

```bash
codex mcp add cortex -- npx -y @versatly/cortex-codex-proxy
```

or in `~/.codex/config.toml`:

```toml
[mcp_servers.cortex]
command = "npx"
args = ["-y", "@versatly/cortex-codex-proxy"]
```

On first run the proxy prints an authorization URL (and tries to open your
browser). After you approve, tokens are cached under
`~/.cortex/codex-proxy/` and refreshed automatically.

## Uninstall

```bash
codex mcp remove cortex
```

Then revoke the connected app in your Cortex account settings, and (if you
used the proxy) delete `~/.cortex/codex-proxy/`.

## Official submission

Manifest metadata for submitting Cortex as an official Codex/OpenAI connector
lives in [`connector-submission/`](connector-submission/).
