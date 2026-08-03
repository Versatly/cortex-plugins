import assert from "node:assert/strict";
import { test } from "node:test";

import { interpretApply, parseCliJson, runApply } from "../src/apply.mjs";

const SETUP_URL = `https://cortex.versatlyai.com/connect/${"b".repeat(43)}`;

test("interpretApply classifies the CLI outcome statuses", () => {
  const connected = interpretApply({
    status: "connected",
    runtime_apply: { directory_refresh: "scheduled" },
  });
  assert.equal(connected.state, "connected");
  assert.match(connected.summary, /scheduled/);

  const unknownCommit = interpretApply({ status: "config_commit_unknown" });
  assert.equal(unknownCommit.state, "resumable");
  assert.match(unknownCommit.summary, /Rerun the exact same command/);

  const pending = interpretApply({ status: "pending_approval", safety_code: "AAAA-BBBB-CCCC" });
  assert.equal(pending.state, "awaiting_approval");
  assert.match(pending.summary, /AAAA-BBBB-CCCC/);

  assert.equal(interpretApply({ status: "provisioning" }).state, "provisioning");
  assert.equal(interpretApply({ status: "ready" }).state, "plan_only");
  assert.equal(interpretApply({ status: "???" }).state, "unknown");
});

test("runApply passes --apply and parses the JSON status", async () => {
  /** @type {string[][]} */
  const commands = [];
  const result = await runApply({
    setupUrl: SETUP_URL,
    installationName: "claw-1",
    waitSeconds: 60,
    env: {},
    resolveOnPath: (cmd) => (cmd === "cortex" ? "/usr/local/bin/cortex" : undefined),
    exec: async (command, args) => {
      commands.push([command, ...args]);
      return {
        code: 0,
        stdout: `${JSON.stringify({ ok: true, status: "connected", installation_id: "inst-2" })}\n`,
        stderr: "",
      };
    },
  });
  assert.deepEqual(commands, [
    [
      "cortex",
      "agents",
      "connect",
      SETUP_URL,
      "--name",
      "claw-1",
      "--wait",
      "60",
      "--apply",
    ],
  ]);
  assert.equal(result.state, "connected");
});

test("runApply supports plan-only and canary flags", async () => {
  /** @type {string[][]} */
  const commands = [];
  const exec = async (command, args) => {
    commands.push([command, ...args]);
    return { code: 0, stdout: '{"ok":true,"status":"ready"}', stderr: "" };
  };
  const plan = await runApply({
    setupUrl: SETUP_URL,
    installationName: "claw-1",
    apply: false,
    env: {},
    exec,
  });
  assert.equal(plan.state, "plan_only");
  assert.ok(!commands[0].includes("--apply"));

  await runApply({ setupUrl: SETUP_URL, installationName: "claw-1", canary: true, env: {}, exec });
  assert.ok(commands[1].includes("--apply"));
  assert.ok(commands[1].includes("--canary"));
});

test("canary without apply is rejected before spawning", async () => {
  await assert.rejects(
    runApply({
      setupUrl: SETUP_URL,
      installationName: "claw-1",
      apply: false,
      canary: true,
      exec: async () => {
        throw new Error("must not spawn");
      },
    }),
    { message: /--canary requires --apply/ },
  );
});

test("CLI failure surfaces the stderr detail", async () => {
  await assert.rejects(
    runApply({
      setupUrl: SETUP_URL,
      installationName: "claw-1",
      env: {},
      exec: async () => ({
        code: 4,
        stdout: "",
        stderr: "another Cortex OpenClaw apply is already running for this enrollment",
      }),
    }),
    { message: /exit 4.*already running/s },
  );
});

test("setup URL validation rejects tampered links before spawning", async () => {
  const exec = async () => {
    throw new Error("must not spawn");
  };
  for (const setupUrl of [
    "https://evil.example/connect/x",
    "ftp://cortex.versatlyai.com/connect/x",
    "https://cortex.versatlyai.com/other/x",
    "https://cortex.versatlyai.com/connect/x?extra=1",
    "https://cortex.versatlyai.com/connect/x#frag",
    "https://user:pw@cortex.versatlyai.com/connect/x",
  ]) {
    await assert.rejects(runApply({ setupUrl, installationName: "a", exec }), {
      message: /unmodified https/,
    });
  }
});

test("parseCliJson recovers the last JSON line", () => {
  assert.deepEqual(parseCliJson('warning\n{"status":"connected"}'), { status: "connected" });
  assert.throws(() => parseCliJson(""), { message: /JSON status/ });
});
