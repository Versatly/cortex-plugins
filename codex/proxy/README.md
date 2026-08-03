# @versatly/cortex-codex-proxy

A thin **stdio ⇄ streamable-HTTP** proxy for the Cortex remote MCP server,
for MCP clients (e.g. some Codex builds) that can only launch stdio servers.

- Remote: `https://cortex.versatlyai.com/api/mcp` (streamable HTTP, stateless)
- Auth: **OAuth 2.1 with dynamic client registration** — driven by the
  official [`@modelcontextprotocol/sdk`](https://www.npmjs.com/package/@modelcontextprotocol/sdk)
  auth client (RFC 9728 resource-metadata discovery, DCR, PKCE, refresh).
  **No API keys.**
- Messages are forwarded verbatim at the transport level — the proxy adds no
  tools and rewrites nothing.

## Usage

```bash
npx -y @versatly/cortex-codex-proxy
```

Codex `~/.codex/config.toml`:

```toml
[mcp_servers.cortex]
command = "npx"
args = ["-y", "@versatly/cortex-codex-proxy"]
```

On first run the proxy prints an authorization URL to stderr (and attempts to
open your browser). Approving the request redirects to a loopback callback
(`http://127.0.0.1:52780/callback` by default), after which the proxy bridges
stdio to the remote server. Tokens are refreshed automatically on expiry.

### Options

```text
--url <url>            MCP server URL (default: https://cortex.versatlyai.com/api/mcp)
--callback-port <n>    loopback port for the OAuth redirect (default: 52780)
--storage-dir <dir>    token storage directory (default: ~/.cortex/codex-proxy)
```

## Security

- OAuth client registration, tokens, and PKCE state are stored per server
  under the storage directory with owner-only permissions (`0700` directory,
  `0600` files on POSIX).
- The loopback callback validates the OAuth `state` parameter against the
  value persisted for the in-flight authorization; mismatches are rejected.
- Nothing is ever written to stdout except proxied MCP JSON-RPC (diagnostics
  go to stderr), so the stdio channel stays protocol-clean.

## Uninstall

Remove the `[mcp_servers.cortex]` entry from your Codex config, delete
`~/.cortex/codex-proxy/`, and revoke the connected app in your Cortex account
settings.

## Development

```bash
npm test   # node --test — unit tests with mocked transports and real loopback HTTP
```
