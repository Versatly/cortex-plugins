# Contributing

Thanks for helping improve the Cortex connector plugins.

## Ground rules

- **Plain modern Node ESM with JSDoc types.** No TypeScript build step, no
  transpilers. Target Node.js >= 20.
- **Dependency-light.** The only runtime dependency in the whole repository is
  `@modelcontextprotocol/sdk` (in `codex/proxy`). Think hard before adding
  anything else.
- **No secrets, ever.** No API keys, tokens, private keys, or fixtures that
  look like them. OAuth and locally generated enrollment keys are the only
  credential mechanisms these plugins touch, and neither belongs in git.
- **Every claimed command must work.** If a README documents a command, it must
  be real and covered by a test where practical.

## Workflow

```bash
npm install
npm run lint
npm test
```

Both `lint` and `test` must pass before opening a PR. CI runs them on Node 20
and 22.

## Tests

Each package uses the built-in `node --test` runner (`test/*.test.mjs`).
Tests must not require network access, a Cortex workspace, or an installed
Hermes/OpenClaw/Codex/Cursor. Use the injectable seams (`exec`, `fs`,
transport factories) that each module already exposes.

## Commit conventions

- Conventional-commit style subjects (`feat:`, `fix:`, `docs:`, ...).
- Sign off your commits (`git commit -s`).

## Releasing

Packages are versioned together. Bump every workspace `package.json`, update
CHANGEs in the PR description, tag `vX.Y.Z`, and publish each public package
with `npm publish --access public` from its directory.
