/**
 * OpenClaw runtime detection.
 *
 * Mirrors the preflight the cortex CLI performs before any mutation
 * (crates/buzz-cli/src/commands/agent_connect.rs): the `openclaw` binary must
 * run, and its idempotent command scheduler (`openclaw cron ...`) must expose
 * the exact flags Cortex's directory-refresh job requires. Verification is
 * read-only — only `--version` and `--help` invocations.
 */

/** Required help-text capabilities, straight from the cortex CLI preflight. */
export const SCHEDULER_CHECKS = [
  {
    args: ["cron", "add", "--help"],
    required: [
      "--declaration-key",
      "--every",
      "--command-argv",
      "--timeout-seconds",
      "--output-max-bytes",
      "--no-deliver",
      "--json",
    ],
    operation: "directory refresh scheduler add capability",
  },
  {
    args: ["cron", "list", "--help"],
    required: ["--all", "--json"],
    operation: "directory refresh scheduler inventory capability",
  },
  {
    args: ["cron", "remove", "--help"],
    required: ["<id>", "--json"],
    operation: "directory refresh scheduler removal capability",
  },
];

/**
 * @typedef {(command: string, args: string[]) => Promise<{ code: number | null, stdout: string, stderr: string }>} Exec
 */

/**
 * @param {{ exec: Exec, binary?: string }} options
 * @returns {Promise<{
 *   installed: boolean,
 *   version: string | undefined,
 *   schedulerOk: boolean,
 *   problems: string[],
 * }>}
 */
export async function detectOpenClaw({ exec, binary = "openclaw" }) {
  /** @type {string[]} */
  const problems = [];
  /** @type {string | undefined} */
  let version;

  let versionResult;
  try {
    versionResult = await exec(binary, ["--version"]);
  } catch (error) {
    problems.push(`could not run OpenClaw: ${/** @type {Error} */ (error).message}`);
    return { installed: false, version: undefined, schedulerOk: false, problems };
  }
  if (versionResult.code !== 0) {
    problems.push(`OpenClaw --version failed with exit ${versionResult.code}`);
    return { installed: false, version: undefined, schedulerOk: false, problems };
  }
  version = versionResult.stdout.trim() || undefined;

  let schedulerOk = true;
  for (const check of SCHEDULER_CHECKS) {
    let result;
    try {
      result = await exec(binary, check.args);
    } catch (error) {
      schedulerOk = false;
      problems.push(`${check.operation}: ${/** @type {Error} */ (error).message}`);
      continue;
    }
    if (result.code !== 0) {
      schedulerOk = false;
      problems.push(`${check.operation}: exit ${result.code}`);
      continue;
    }
    const help = `${result.stdout}\n${result.stderr}`;
    const missing = check.required.filter((flag) => !help.includes(flag));
    if (missing.length > 0) {
      schedulerOk = false;
      problems.push(
        `${check.operation}: missing ${missing.join(", ")} — upgrade OpenClaw before applying a Cortex agent`,
      );
    }
  }

  return { installed: true, version, schedulerOk, problems };
}
