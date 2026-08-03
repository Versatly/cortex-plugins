# Codex (OpenAI) connector submission

Metadata for submitting Cortex as an official connector for Codex / the
OpenAI connector directory.

## Contents

- `manifest.json` — name, description, server URL, transport, auth type
  (**OAuth 2.1 with dynamic client registration — no API keys**), categories,
  stdio fallback command, tool list, contact.
- `logo.svg` — **placeholder** logo. Replace with the final brand asset
  before submission.

## Known-good essentials

| Field | Value |
|---|---|
| Name | Cortex |
| Server URL | `https://cortex.versatlyai.com/api/mcp` |
| Protocol | MCP over streamable HTTP (stateless) |
| Auth | OAuth 2.1, dynamic client registration; resource metadata at `/.well-known/oauth-protected-resource/api/mcp` |
| API keys | None |
| stdio fallback | `npx -y @versatly/cortex-codex-proxy` |

## TODO before submitting

- [ ] **Verify the actual OpenAI/Codex submission process and schema.** As of
      writing there is no single public "connector manifest" schema for Codex;
      `manifest.json` is our own structure carrying the clearly-known
      essentials. Map these values onto the live submission form (or the
      ChatGPT connectors / apps process if Codex routes through it) and do not
      invent additional fields.
- [ ] Verify current Codex CLI syntax (`codex mcp add`, `codex mcp login`,
      `experimental_use_rmcp_client`) against the shipping release and update
      `../README.md`.
- [ ] Replace `logo.svg` with the final brand asset in the required
      format/dimensions.
- [ ] Confirm the production server passes whatever automated validation
      OpenAI runs (initialize + tools/list, RFC 9728 discovery, 401 with
      `WWW-Authenticate: Bearer resource_metadata=...`).
