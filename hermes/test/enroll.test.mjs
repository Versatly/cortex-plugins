import assert from "node:assert/strict";
import { test } from "node:test";

import {
  interpretEnrollment,
  parseCliJson,
  resolveCortexCommand,
  runEnrollment,
} from "../src/enroll.mjs";

const SETUP_URL = `https://cortex.versatlyai.com/connect/${"a".repeat(43)}`;

test("resolveCortexCommand prefers override, then PATH, then npx launcher", () => {
  assert.deepEqual(resolveCortexCommand({ env: { CORTEX_CLI: "/opt/cortex" } }), ["/opt/cortex"]);
  assert.deepEqual(
    resolveCortexCommand({ env: {}, resolveOnPath: (cmd) => (cmd === "cortex" ? "/usr/bin/cortex" : undefined) }),
    ["cortex"],
  );
  assert.deepEqual(resolveCortexCommand({ env: {}, resolveOnPath: () => undefined }), [
    "npx",
    "--yes",
    "@versatly/cortex",
  ]);
});

test("parseCliJson takes the last JSON line and ignores noise", () => {
  const stdout = ["npm warn something", '{"ok":false,"status":"stale"}', '{"ok":true,"status":"pending_approval"}', ""].join("\n");
  assert.deepEqual(parseCliJson(stdout), { ok: true, status: "pending_approval" });
  assert.throws(() => parseCliJson("no json here"), { message: /did not emit a JSON status/ });
});

test("interpretEnrollment maps CLI statuses", () => {
  assert.equal(interpretEnrollment({ status: "enrolled_connector_pending" }).state, "enrolled");
  const pending = interpretEnrollment({ status: "pending_approval", safety_code: "AB12-CD34-EF56" });
  assert.equal(pending.state, "awaiting_approval");
  assert.match(pending.summary, /AB12-CD34-EF56/);
  assert.match(pending.summary, /resumable/);
  assert.equal(interpretEnrollment({ status: "provisioning" }).state, "provisioning");
  assert.equal(interpretEnrollment({ status: "weird" }).state, "unknown");
});

test("runEnrollment builds the cortex agents connect command and parses output", async () => {
  /** @type {Array<{ command: string, args: string[] }>} */
  const calls = [];
  const result = await runEnrollment({
    setupUrl: SETUP_URL,
    installationName: "build-agent",
    waitSeconds: 120,
    env: {},
    resolveOnPath: () => undefined,
    exec: async (command, args) => {
      calls.push({ command, args });
      return {
        code: 0,
        stdout: `${JSON.stringify({
          ok: true,
          status: "enrolled_connector_pending",
          installation_id: "inst-1",
          credential_file: "/home/p/.config/cortex-agent/enrollments/x.json",
          config: { installation_id: "inst-1" },
        })}\n`,
        stderr: "",
      };
    },
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].command, "npx");
  assert.deepEqual(calls[0].args, [
    "--yes",
    "@versatly/cortex",
    "agents",
    "connect",
    SETUP_URL,
    "--name",
    "build-agent",
    "--wait",
    "120",
  ]);
  assert.equal(result.state, "enrolled");
  assert.equal(result.status.credential_file, "/home/p/.config/cortex-agent/enrollments/x.json");
});

test("runEnrollment surfaces CLI failures with stderr detail", async () => {
  await assert.rejects(
    runEnrollment({
      setupUrl: SETUP_URL,
      installationName: "x",
      exec: async () => ({ code: 3, stdout: "", stderr: "this Cortex agent enrollment has been revoked" }),
    }),
    { message: /exit 3.*revoked/s },
  );
});

test("runEnrollment validates the setup URL and name before spawning", async () => {
  const exec = async () => {
    throw new Error("must not spawn");
  };
  for (const setupUrl of [
    "http://cortex.versatlyai.com/connect/x",
    "https://cortex.versatlyai.com/other/x",
    "https://evil.example/connect/x",
    "https://cortex.versatlyai.com/connect/x?resume=1",
  ]) {
    await assert.rejects(runEnrollment({ setupUrl, installationName: "x", exec }), {
      message: /unmodified https/,
    });
  }
  await assert.rejects(
    runEnrollment({ setupUrl: SETUP_URL, installationName: "bad!name", exec }),
    { message: /installation name/ },
  );
});
