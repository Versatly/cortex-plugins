#!/usr/bin/env node
/**
 * cortex-openclaw-connect — deterministic one-step OpenClaw setup.
 *
 *   cortex-openclaw-connect <setup-url> --name <installation-name>
 *     [--apply] [--canary] [--wait <seconds>] [--detect-only]
 *
 * Verifies the OpenClaw runtime and its idempotent command scheduler
 * (read-only --version/--help probes), then delegates the transaction to
 * `cortex agents connect <url> --apply`. Every stage is safely resumable by
 * rerunning the exact same command.
 */
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

import { detectOpenClaw } from "../src/detect.mjs";
import { execCapture, runApply } from "../src/apply.mjs";

const USAGE = `Usage: cortex-openclaw-connect <setup-url> --name <name> [options]

Options:
  --name <name>     installation name shown to the approving owner (required)
  --apply           perform the deterministic one-step OpenClaw setup (default)
  --plan            plan only: skip --apply, print the secret-safe runtime plan
  --canary          send the OpenClaw canary message after connect (requires apply)
  --wait <seconds>  how long to wait for owner approval (default: 0)
  --detect-only     print OpenClaw runtime detection JSON and exit
  --help, -h        show this help`;

/** @param {string[]} argv */
function parse(argv) {
  const options = {
    setupUrl: /** @type {string | undefined} */ (undefined),
    name: /** @type {string | undefined} */ (undefined),
    apply: true,
    canary: false,
    wait: 0,
    detectOnly: false,
    help: false,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const next = () => {
      const value = argv[index + 1];
      if (value === undefined) throw new Error(`${arg} requires a value`);
      index += 1;
      return value;
    };
    if (arg === "--name") options.name = next();
    else if (arg === "--apply") options.apply = true;
    else if (arg === "--plan") options.apply = false;
    else if (arg === "--canary") options.canary = true;
    else if (arg === "--wait") options.wait = Number(next());
    else if (arg === "--detect-only") options.detectOnly = true;
    else if (arg === "--help" || arg === "-h") options.help = true;
    else if (!arg.startsWith("--") && options.setupUrl === undefined) options.setupUrl = arg;
    else throw new Error(`unknown option: ${arg}`);
  }
  return options;
}

export async function main(argv = process.argv.slice(2)) {
  const options = parse(argv);
  if (options.help) {
    console.log(USAGE);
    return 0;
  }

  const detection = await detectOpenClaw({ exec: execCapture });
  if (options.detectOnly) {
    console.log(JSON.stringify(detection, null, 2));
    return detection.installed && detection.schedulerOk ? 0 : 1;
  }
  if (!options.setupUrl || !options.name) {
    console.error(USAGE);
    return 2;
  }
  if (!detection.installed) {
    console.error(`OpenClaw was not found on PATH: ${detection.problems.join("; ")}`);
    return 1;
  }
  if (options.apply && !detection.schedulerOk) {
    console.error(
      `OpenClaw does not expose the required idempotent command scheduler; upgrade OpenClaw before applying. Problems: ${detection.problems.join("; ")}`,
    );
    return 1;
  }

  const result = await runApply({
    setupUrl: options.setupUrl,
    installationName: options.name,
    apply: options.apply,
    canary: options.canary,
    waitSeconds: options.wait,
  });
  console.log(
    JSON.stringify(
      { ok: true, state: result.state, message: result.summary, status: result.status },
      null,
      2,
    ),
  );
  return result.state === "unknown" ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then(
    (code) => process.exit(code),
    (error) => {
      console.error(`cortex-openclaw-connect failed: ${error.message}`);
      process.exit(1);
    },
  );
}
