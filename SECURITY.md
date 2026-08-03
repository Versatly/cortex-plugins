# Security Policy

## Supported versions

Only the latest published version of each package receives security fixes.

## Reporting a vulnerability

Please do **not** open a public issue for security reports.

- Preferred: use GitHub's private vulnerability reporting ("Report a
  vulnerability") on this repository.
- Or email: [pedro@versatly.com](mailto:pedro@versatly.com).

We aim to acknowledge reports within 3 business days.

## Scope notes

- These packages never handle long-lived shared secrets. Remote MCP access is
  OAuth 2.1 (authorization code + PKCE, dynamic client registration). Agent
  enrollment keys are generated locally by the `cortex` CLI and stored in
  owner-only files outside this codebase.
- `@versatly/cortex-codex-proxy` stores OAuth tokens on disk under the user's
  home directory with owner-only permissions. Anything that weakens those
  permissions, leaks tokens to stdout/stderr, or bypasses state/PKCE checks is
  in scope and high severity.
- The Hermes and OpenClaw plugins deliberately never read or copy the
  enrollment private key; they reference the CLI's credential file by path.
  Any change that surfaces the key material is in scope and high severity.
