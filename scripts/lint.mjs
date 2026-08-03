#!/usr/bin/env node
/**
 * Dependency-free lint gate:
 *  1. Syntax-checks every .mjs file in the repository (spawns `node --check`).
 *  2. Validates workspace package metadata (scoped name, version, license,
 *     type, engines) so marketplace-facing fields never drift.
 *  3. Rejects obvious secret material (long hex/nsec-looking literals).
 */
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const repoRoot = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SKIP_DIRS = new Set(["node_modules", ".git", "coverage"]);
const WORKSPACES = ["cursor", "codex/proxy", "hermes", "openclaw"];

/** @param {string} dir @returns {string[]} */
function walk(dir) {
  /** @type {string[]} */
  const files = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) files.push(...walk(full));
    } else if (entry.isFile()) {
      files.push(full);
    }
  }
  return files;
}

const failures = [];
const files = walk(repoRoot);

// 1. Syntax check all ESM sources.
for (const file of files.filter((f) => f.endsWith(".mjs"))) {
  const result = spawnSync(process.execPath, ["--check", file], {
    encoding: "utf8",
  });
  if (result.status !== 0) {
    failures.push(`syntax: ${path.relative(repoRoot, file)}\n${result.stderr}`);
  }
}

// 2. Workspace metadata.
for (const workspace of WORKSPACES) {
  const manifestPath = path.join(repoRoot, workspace, "package.json");
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  const problems = [];
  if (!/^@versatly\/[a-z0-9-]+$/.test(manifest.name ?? "")) {
    problems.push(`name must be @versatly/-scoped, got ${manifest.name}`);
  }
  if (manifest.version !== "0.1.0") {
    problems.push(`version must be 0.1.0, got ${manifest.version}`);
  }
  if (manifest.license !== "MIT") {
    problems.push(`license must be MIT, got ${manifest.license}`);
  }
  if (manifest.type !== "module") {
    problems.push("type must be module");
  }
  if (manifest.engines?.node !== ">=20") {
    problems.push("engines.node must be >=20");
  }
  if (!manifest.scripts?.test?.includes("node --test")) {
    problems.push("scripts.test must use node --test");
  }
  if (problems.length > 0) {
    failures.push(`metadata: ${workspace}/package.json\n  ${problems.join("\n  ")}`);
  }
}

// 3. Secret scan (defense in depth; this repo must never contain credentials).
const SECRET_PATTERNS = [
  /nsec1[02-9ac-hj-np-z]{20,}/, // bech32 Nostr private keys
  /\b(sk|pk)_(live|test)_[A-Za-z0-9]{16,}/, // Clerk/Stripe-style keys
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
];
for (const file of files.filter(
  (f) => /\.(mjs|json|md|toml|yml|yaml)$/.test(f) && !f.endsWith("package-lock.json"),
)) {
  const text = readFileSync(file, "utf8");
  for (const pattern of SECRET_PATTERNS) {
    if (pattern.test(text)) {
      failures.push(`secret-like content (${pattern}): ${path.relative(repoRoot, file)}`);
    }
  }
}

if (failures.length > 0) {
  console.error(`lint failed (${failures.length} problem${failures.length === 1 ? "" : "s"}):\n`);
  for (const failure of failures) console.error(`- ${failure}\n`);
  process.exit(1);
}
console.log(`lint ok: ${files.filter((f) => f.endsWith(".mjs")).length} modules checked, ${WORKSPACES.length} workspaces validated`);
