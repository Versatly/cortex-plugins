#!/usr/bin/env node
/**
 * cortex-hermes-connect — enroll a Hermes agent into a Cortex workspace.
 *
 *   cortex-hermes-connect <setup-url> --name <installation-name>
 *     [--profile <hermes-profile>] [--wait <seconds>] [--detect-only]
 *
 * 1. Detects the Hermes installation (executable + named profiles).
 * 2. Runs headless enrollment via the cortex CLI (`agents connect`).
 *    The workspace owner approves the agent in Cortex Desktop or the Cortex
 *    web approval page; this command is safe to rerun until approved.
 * 3. On success, writes `cortex-gateway.env` into the selected profile home
 *    (or the Hermes root) so the Hermes agent can reach the Buzz relay.
 */
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

import { detectHermes } from "../src/detect.mjs";
import { runEnrollment } from "../src/enroll.mjs";
import { writeGatewayEnv } from "../src/configure.mjs";

const USAGE = `Usage: cortex-hermes-connect <setup-url> --name <name> [options]

Options:
  --name <name>        installation name shown to the approving owner (required)
  --profile <name>     named Hermes profile to configure (default: Hermes root)
  --wait <seconds>     how long to wait for owner approval (default: 0 — report and exit)
  --detect-only        print Hermes discovery JSON and exit
  --help, -h           show this help`;

/** @param {string[]} argv */
function parse(argv) {
  const options = {
    setupUrl: /** @type {string | undefined} */ (undefined),
    name: /** @type {string | undefined} */ (undefined),
    profile: /** @type {string | undefined} */ (undefined),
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
    else if (arg === "--profile") options.profile = next();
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

  const discovery = detectHermes();
  if (options.detectOnly) {
    console.log(JSON.stringify(discovery, null, 2));
    return discovery.installed ? 0 : 1;
  }
  if (!options.setupUrl || !options.name) {
    console.error(USAGE);
    return 2;
  }
  if (!discovery.installed) {
    console.error(
      "Hermes was not found (no hermes-acp on PATH or in the canonical Hermes virtual environments). Install Hermes first.",
    );
    return 1;
  }
  /** @type {string} */
  let targetDir = discovery.root;
  let hermesHome;
  if (options.profile) {
    const profile = discovery.profiles.find((candidate) => candidate.name === options.profile);
    if (!profile) {
      console.error(
        `Hermes profile "${options.profile}" was not found. Known profiles: ${
          discovery.profiles.map((p) => p.name).join(", ") || "(none)"
        }`,
      );
      return 1;
    }
    targetDir = profile.home;
    hermesHome = profile.home;
  }

  const enrollment = await runEnrollment({
    setupUrl: options.setupUrl,
    installationName: options.name,
    waitSeconds: options.wait,
  });
  if (enrollment.state !== "enrolled") {
    console.log(JSON.stringify({ ok: true, state: enrollment.state, message: enrollment.summary, status: enrollment.status }, null, 2));
    return 0;
  }

  const written = writeGatewayEnv({
    targetDir,
    hermesHome,
    config: enrollment.status.config,
    credentialFile: enrollment.status.credential_file,
  });
  console.log(
    JSON.stringify(
      {
        ok: true,
        state: "configured",
        message: `Enrollment complete. Wrote ${written.path}. Load it into the Hermes agent environment to reach the Buzz relay.`,
        gateway_env: written.path,
        settings: Object.fromEntries(written.entries),
      },
      null,
      2,
    ),
  );
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then(
    (code) => process.exit(code),
    (error) => {
      console.error(`cortex-hermes-connect failed: ${error.message}`);
      process.exit(1);
    },
  );
}
