import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, statSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

import { buildGatewayEnv, renderGatewayEnv, writeGatewayEnv } from "../src/configure.mjs";

const READY_CONFIG = {
  protocol: "cortex-agent-runtime-v2",
  status: "ready",
  installation_id: "inst-abc",
  runtime: "hermes",
  respond_to: "channel-42",
  owner_pubkey: "f".repeat(64),
  relay: {
    websocket_url: "wss://relay.versatlyai.com/ws",
    http_url: "https://relay.versatlyai.com",
    community_id: "community-7",
  },
};

const CREDENTIAL_FILE = path.join("home", "config", "cortex-agent", "enrollments", "inst-abc.json");

test("buildGatewayEnv maps the ready config onto the documented setting names", () => {
  const entries = buildGatewayEnv({
    config: READY_CONFIG,
    credentialFile: CREDENTIAL_FILE,
    hermesHome: "/hermes/profiles/ocean",
  });
  assert.deepEqual(entries, [
    ["HERMES_HOME", "/hermes/profiles/ocean"],
    ["CORTEX_API_URL", "https://cortex.versatlyai.com"],
    ["CORTEX_ENROLLMENT_ID", "inst-abc"],
    ["CORTEX_AGENT_CREDENTIAL_FILE", CREDENTIAL_FILE],
    ["CORTEX_RELAY_URL", "wss://relay.versatlyai.com/ws"],
    ["CORTEX_RELAY_HTTP_URL", "https://relay.versatlyai.com"],
    ["CORTEX_COMMUNITY_ID", "community-7"],
    ["CORTEX_RESPOND_TO", "channel-42"],
    ["CORTEX_OWNER_PUBKEY", "f".repeat(64)],
  ]);
});

test("buildGatewayEnv never emits key material", () => {
  const config = { ...READY_CONFIG, auth_tag: "should-not-appear", nsec: "should-not-appear" };
  const rendered = renderGatewayEnv(buildGatewayEnv({ config, credentialFile: CREDENTIAL_FILE }));
  assert.ok(!rendered.includes("should-not-appear"));
  assert.ok(!/nsec/i.test(rendered));
});

test("buildGatewayEnv fails closed on missing relay coordinates", () => {
  const broken = { ...READY_CONFIG, relay: { ...READY_CONFIG.relay, websocket_url: "" } };
  assert.throws(() => buildGatewayEnv({ config: broken, credentialFile: CREDENTIAL_FILE }), {
    message: /relay\.websocket_url/,
  });
  assert.throws(() => buildGatewayEnv({ config: READY_CONFIG, credentialFile: "" }), {
    message: /credentialFile/,
  });
});

test("buildGatewayEnv rejects values with line breaks", () => {
  const sneaky = { ...READY_CONFIG, respond_to: "a\nCORTEX_EVIL=1" };
  assert.throws(() => buildGatewayEnv({ config: sneaky, credentialFile: CREDENTIAL_FILE }), {
    message: /line break/,
  });
});

test("writeGatewayEnv writes an owner-only dotenv file", () => {
  const targetDir = path.join(mkdtempSync(path.join(os.tmpdir(), "cortex-hermes-env-")), "profile");
  const { path: file, entries } = writeGatewayEnv({
    targetDir,
    config: READY_CONFIG,
    credentialFile: CREDENTIAL_FILE,
  });
  assert.equal(file, path.join(targetDir, "cortex-gateway.env"));
  const text = readFileSync(file, "utf8");
  assert.match(text, /^# Cortex gateway configuration/);
  for (const [key, value] of entries) {
    assert.ok(text.includes(`${key}=${value}`));
  }
  if (process.platform !== "win32") {
    assert.equal(statSync(file).mode & 0o777, 0o600);
  }
});

test("writeGatewayEnv accepts an injected fs", () => {
  /** @type {string[]} */
  const operations = [];
  const fakeFs = {
    mkdirSync: (dir) => operations.push(`mkdir:${dir}`),
    writeFileSync: (file) => operations.push(`write:${file}`),
    chmodSync: (file) => operations.push(`chmod:${file}`),
  };
  const { path: file } = writeGatewayEnv({
    targetDir: "/virtual/profile",
    config: READY_CONFIG,
    credentialFile: CREDENTIAL_FILE,
    fs: /** @type {any} */ (fakeFs),
  });
  assert.equal(file, path.join("/virtual/profile", "cortex-gateway.env"));
  assert.ok(operations.some((op) => op.startsWith("mkdir:")));
  assert.ok(operations.some((op) => op.startsWith("write:")));
});
