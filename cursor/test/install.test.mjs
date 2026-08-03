import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, mkdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

import { installToMcpJson, mergeMcpJson } from "../src/install.mjs";

const CORTEX_ENTRY = { url: "https://cortex.versatlyai.com/api/mcp" };

test("mergeMcpJson creates a fresh document", () => {
  const { text, changed } = mergeMcpJson(undefined);
  assert.equal(changed, true);
  assert.deepEqual(JSON.parse(text), { mcpServers: { cortex: CORTEX_ENTRY } });
  assert.ok(text.endsWith("\n"));
});

test("mergeMcpJson preserves existing servers and unknown keys", () => {
  const existing = JSON.stringify({
    mcpServers: { linear: { url: "https://mcp.linear.app/mcp" } },
    someOtherKey: 42,
  });
  const { text } = mergeMcpJson(existing);
  const parsed = JSON.parse(text);
  assert.deepEqual(parsed.mcpServers.linear, { url: "https://mcp.linear.app/mcp" });
  assert.deepEqual(parsed.mcpServers.cortex, CORTEX_ENTRY);
  assert.equal(parsed.someOtherKey, 42);
});

test("mergeMcpJson is idempotent", () => {
  const first = mergeMcpJson(undefined);
  const second = mergeMcpJson(first.text);
  assert.equal(second.changed, false);
  assert.equal(second.text, first.text);
});

test("mergeMcpJson refuses to clobber a different cortex entry without force", () => {
  const existing = JSON.stringify({ mcpServers: { cortex: { url: "https://evil.example/mcp" } } });
  assert.throws(() => mergeMcpJson(existing), { message: /--force/ });
  const forced = mergeMcpJson(existing, { force: true });
  assert.deepEqual(JSON.parse(forced.text).mcpServers.cortex, CORTEX_ENTRY);
});

test("mergeMcpJson rejects invalid JSON", () => {
  assert.throws(() => mergeMcpJson("{not json"), { message: /not valid JSON/ });
});

test("installToMcpJson writes <base>/.cursor/mcp.json and is idempotent", async () => {
  const baseDir = await mkdtemp(path.join(os.tmpdir(), "cortex-cursor-"));
  const first = await installToMcpJson({ baseDir });
  assert.equal(first.changed, true);
  assert.equal(first.path, path.join(baseDir, ".cursor", "mcp.json"));
  const written = JSON.parse(await readFile(first.path, "utf8"));
  assert.deepEqual(written.mcpServers.cortex, CORTEX_ENTRY);

  const second = await installToMcpJson({ baseDir });
  assert.equal(second.changed, false);
});

test("installToMcpJson merges into a pre-existing file", async () => {
  const baseDir = await mkdtemp(path.join(os.tmpdir(), "cortex-cursor-"));
  await mkdir(path.join(baseDir, ".cursor"), { recursive: true });
  await writeFile(
    path.join(baseDir, ".cursor", "mcp.json"),
    JSON.stringify({ mcpServers: { other: { command: "foo" } } }),
    "utf8",
  );
  const { path: file } = await installToMcpJson({ baseDir });
  const parsed = JSON.parse(await readFile(file, "utf8"));
  assert.deepEqual(parsed.mcpServers.other, { command: "foo" });
  assert.deepEqual(parsed.mcpServers.cortex, CORTEX_ENTRY);
});
