import assert from "node:assert/strict";
import { test } from "node:test";

import { SCHEDULER_CHECKS, detectOpenClaw } from "../src/detect.mjs";

const FULL_CRON_ADD_HELP = `Usage: openclaw cron add [options]
  --name <name>  --description <text>  --every <interval>  --session <mode>
  --command-argv <json>  --declaration-key <key>  --no-deliver
  --timeout-seconds <n>  --output-max-bytes <n>  --json`;
const FULL_CRON_LIST_HELP = "Usage: openclaw cron list [--all] [--json]";
const FULL_CRON_REMOVE_HELP = "Usage: openclaw cron remove <id> [--json]";

/** @param {Record<string, { code?: number, stdout?: string, stderr?: string }>} responses */
function makeExec(responses) {
  /** @type {string[]} */
  const calls = [];
  const exec = async (command, args) => {
    const key = [command, ...args].join(" ");
    calls.push(key);
    const response = responses[key];
    if (!response) throw new Error(`unexpected exec: ${key}`);
    return { code: response.code ?? 0, stdout: response.stdout ?? "", stderr: response.stderr ?? "" };
  };
  return { exec, calls };
}

const HEALTHY = {
  "openclaw --version": { stdout: "2026.7.2-beta.5\n" },
  "openclaw cron add --help": { stdout: FULL_CRON_ADD_HELP },
  "openclaw cron list --help": { stdout: FULL_CRON_LIST_HELP },
  "openclaw cron remove --help": { stdout: FULL_CRON_REMOVE_HELP },
};

test("healthy runtime passes every scheduler capability check", async () => {
  const { exec, calls } = makeExec(HEALTHY);
  const result = await detectOpenClaw({ exec });
  assert.deepEqual(result, {
    installed: true,
    version: "2026.7.2-beta.5",
    schedulerOk: true,
    problems: [],
  });
  assert.deepEqual(calls, [
    "openclaw --version",
    "openclaw cron add --help",
    "openclaw cron list --help",
    "openclaw cron remove --help",
  ]);
});

test("missing binary reports not installed without further probes", async () => {
  const exec = async () => {
    throw new Error("ENOENT: openclaw not found");
  };
  const result = await detectOpenClaw({ exec });
  assert.equal(result.installed, false);
  assert.equal(result.schedulerOk, false);
  assert.match(result.problems[0], /could not run OpenClaw/);
});

test("missing scheduler flags fail the capability check with named flags", async () => {
  const { exec } = makeExec({
    ...HEALTHY,
    "openclaw cron add --help": { stdout: "Usage: openclaw cron add --every <interval> --json" },
  });
  const result = await detectOpenClaw({ exec });
  assert.equal(result.installed, true);
  assert.equal(result.schedulerOk, false);
  assert.match(result.problems[0], /--declaration-key/);
  assert.match(result.problems[0], /upgrade OpenClaw/);
});

test("help text is searched across stdout and stderr", async () => {
  const { exec } = makeExec({
    ...HEALTHY,
    "openclaw cron list --help": { stdout: "", stderr: FULL_CRON_LIST_HELP },
  });
  const result = await detectOpenClaw({ exec });
  assert.equal(result.schedulerOk, true);
});

test("non-zero help exit marks the scheduler unusable", async () => {
  const { exec } = makeExec({
    ...HEALTHY,
    "openclaw cron remove --help": { code: 2 },
  });
  const result = await detectOpenClaw({ exec });
  assert.equal(result.schedulerOk, false);
  assert.match(result.problems[0], /removal capability: exit 2/);
});

test("required flags stay in sync with the cortex CLI preflight", () => {
  assert.deepEqual(SCHEDULER_CHECKS[0].required, [
    "--declaration-key",
    "--every",
    "--command-argv",
    "--timeout-seconds",
    "--output-max-bytes",
    "--no-deliver",
    "--json",
  ]);
});
