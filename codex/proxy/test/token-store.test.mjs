import assert from "node:assert/strict";
import { mkdtemp, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

import { TokenStore } from "../src/token-store.mjs";

async function makeStore(serverUrl = "https://cortex.versatlyai.com/api/mcp") {
  const baseDir = await mkdtemp(path.join(os.tmpdir(), "cortex-proxy-store-"));
  return { store: new TokenStore({ baseDir, serverUrl }), baseDir };
}

test("json round-trip and missing reads", async () => {
  const { store } = await makeStore();
  assert.equal(await store.readJson("tokens.json"), undefined);
  await store.writeJson("tokens.json", { access_token: "redacted-example", expires_in: 3600 });
  assert.deepEqual(await store.readJson("tokens.json"), {
    access_token: "redacted-example",
    expires_in: 3600,
  });
});

test("different server URLs use disjoint directories", async () => {
  const baseDir = await mkdtemp(path.join(os.tmpdir(), "cortex-proxy-store-"));
  const a = new TokenStore({ baseDir, serverUrl: "https://a.example/mcp" });
  const b = new TokenStore({ baseDir, serverUrl: "https://b.example/mcp" });
  assert.notEqual(a.dir, b.dir);
  await a.writeText("state.txt", "aaa");
  assert.equal(await b.readText("state.txt"), undefined);
});

test("entry names are constrained to safe characters", async () => {
  const { store } = await makeStore();
  assert.throws(() => store.pathFor("../escape"), { message: /invalid store entry name/ });
  assert.throws(() => store.pathFor("a/b"), { message: /invalid store entry name/ });
});

test("owner-only permissions on POSIX", { skip: process.platform === "win32" }, async () => {
  const { store } = await makeStore();
  await store.writeText("tokens.json", "{}");
  const dirMode = (await stat(store.dir)).mode & 0o777;
  const fileMode = (await stat(store.pathFor("tokens.json"))).mode & 0o777;
  assert.equal(dirMode, 0o700);
  assert.equal(fileMode, 0o600);
});

test("corrupt JSON produces an actionable error", async () => {
  const { store } = await makeStore();
  await store.writeText("client-info.json", "{nope");
  await assert.rejects(() => store.readJson("client-info.json"), { message: /corrupt/ });
});

test("clear removes everything", async () => {
  const { store } = await makeStore();
  await store.writeText("tokens.json", "{}");
  await store.clear();
  assert.equal(await store.readText("tokens.json"), undefined);
});
