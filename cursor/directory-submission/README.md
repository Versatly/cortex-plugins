# Cursor MCP directory submission

Assets and metadata for submitting the Cortex remote MCP server to Cursor's
MCP directory.

## Contents

- `metadata.json` — name, description, server URL, transport, auth type
  (**OAuth 2.1 with dynamic client registration — no API keys**), categories,
  tool list, contact.
- `logo.svg` — **placeholder** logo. Replace with the final Versatly/Cortex
  brand mark before submitting (square, works at 64×64, no text baked in).

## Known-good essentials

These fields are certain and must appear in any submission form:

| Field | Value |
|---|---|
| Name | Cortex |
| Server URL | `https://cortex.versatlyai.com/api/mcp` |
| Transport | Streamable HTTP (stateless) |
| Auth | OAuth 2.1, dynamic client registration (RFC 9728 resource metadata at `/.well-known/oauth-protected-resource/api/mcp`) |
| API keys | None — do not fill any API-key field |
| Install deeplink | see `metadata.json` `install_deeplink` |

## TODO before submitting

- [ ] **Verify the live submission form fields** at Cursor's directory
      submission page (docs.cursor.com → MCP directory). The exact field
      names/schema of `metadata.json` are our own structure for the
      known-essential data, not an official Cursor schema — map them onto
      whatever the form actually asks for. Do not invent extra fields.
- [ ] Verify the current category taxonomy Cursor offers and pick from it
      (ours are provisional: productivity, collaboration, knowledge-base,
      agents).
- [ ] Replace `logo.svg` with the final brand asset in whatever
      dimensions/format the form requires (PNG may be required).
- [ ] Verify the "Add to Cursor" badge asset URL used in `../README.md`.
- [ ] Confirm the production server passes Cursor's automated MCP validation
      (initialize + tools/list over streamable HTTP, 401 with
      `WWW-Authenticate: Bearer resource_metadata=...`).
