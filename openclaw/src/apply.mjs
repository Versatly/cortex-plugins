/**
 * Deterministic one-step OpenClaw apply, delegated to the cortex CLI:
 * `cortex agents connect <setup-url> --apply` (Cortex PR #52 behavior).
 * The CLI owns the whole transaction — journaled phases, config validation,
 * convergence wait, authenticated probe, scheduled directory refresh — and is
 * safely resumable by rerunning the exact same command. This module builds
 * the command, parses the CLI's JSON status, and classifies the outcome.
 */
import { spawn } from "node:child_process";

export const CORTEX_NPM_LAUNCHER = "@versatly/cortex";

/**
 * @param {{ env?: Record<string, string | undefined>, resolveOnPath?: (cmd: string) => string | undefined }} [options]
 * @returns {string[]}
 */
export function resolveCortexCommand({ env = process.env, resolveOnPath = () => undefined } = {}) {
  const override = env.CORTEX_CLI?.trim();
  if (override) return [override];
  if (resolveOnPath("cortex")) return ["cortex"];
  return ["npx", "--yes", CORTEX_NPM_LAUNCHER];
}

/**
 * @param {string} command
 * @param {string[]} args
 * @returns {Promise<{ code: number | null, stdout: string, stderr: string }>}
 */
export function execCapture(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: ["ignore", "pipe", "pipe"],
      shell: false,
      windowsHide: true,
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    child.once("error", reject);
    child.once("close", (code) => resolve({ code, stdout, stderr }));
  });
}

/** @param {string} stdout @returns {Record<string, any>} */
export function parseCliJson(stdout) {
  const lines = stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    if (lines[index].startsWith("{")) {
      try {
        return JSON.parse(lines[index]);
      } catch {
        // keep scanning upwards
      }
    }
  }
  throw new Error("cortex CLI did not emit a JSON status object");
}

/**
 * Classify the CLI's apply outcome for the OpenClaw runtime.
 *
 * @param {Record<string, any>} status
 * @returns {{ state: "connected" | "resumable" | "awaiting_approval" | "provisioning" | "plan_only" | "unknown", summary: string, status: Record<string, any> }}
 */
export function interpretApply(status) {
  switch (status.status) {
    case "connected":
      return {
        state: "connected",
        summary: `OpenClaw is connected. Directory refresh: ${
          status.runtime_apply?.directory_refresh ?? "not scheduled"
        }.`,
        status,
      };
    case "config_commit_unknown":
      return {
        state: "resumable",
        summary:
          "The OpenClaw save outcome is unconfirmed; no restart, probe, or canary was attempted. Rerun the exact same command — it re-reads authored state before any later effect.",
        status,
      };
    case "pending_approval":
      return {
        state: "awaiting_approval",
        summary: `Waiting for the workspace owner to approve this agent (safety code ${
          status.safety_code ?? "unknown"
        }). Approval happens in Cortex Desktop or the Cortex web approval page; rerun the same command afterwards.`,
        status,
      };
    case "provisioning":
      return {
        state: "provisioning",
        summary: "Approved; Cortex is provisioning Bot grants. Rerun the same command to finish.",
        status,
      };
    case "ready":
      return {
        state: "plan_only",
        summary:
          "Enrollment is ready and a secret-safe runtime plan was produced without --apply. Rerun with --apply for the deterministic one-step OpenClaw setup.",
        status,
      };
    default:
      return { state: "unknown", summary: `cortex CLI reported status ${JSON.stringify(status.status)}`, status };
  }
}

/**
 * Run the one-step apply.
 *
 * @param {{
 *   setupUrl: string,
 *   installationName: string,
 *   apply?: boolean,
 *   canary?: boolean,
 *   waitSeconds?: number,
 *   env?: Record<string, string | undefined>,
 *   resolveOnPath?: (cmd: string) => string | undefined,
 *   exec?: typeof execCapture,
 * }} options
 * @returns {Promise<ReturnType<typeof interpretApply> & { command: string[] }>}
 */
export async function runApply({
  setupUrl,
  installationName,
  apply = true,
  canary = false,
  waitSeconds = 0,
  env,
  resolveOnPath,
  exec = execCapture,
}) {
  if (canary && !apply) {
    throw new Error("--canary requires --apply and is never enabled by default");
  }
  const url = new URL(setupUrl);
  if (
    url.protocol !== "https:" ||
    url.host !== "cortex.versatlyai.com" ||
    !url.pathname.startsWith("/connect/") ||
    url.search !== "" ||
    url.hash !== "" ||
    url.username !== "" ||
    url.password !== ""
  ) {
    throw new Error(
      "setup URL must be an unmodified https://cortex.versatlyai.com/connect/... link",
    );
  }
  if (!/^[a-z0-9][a-z0-9._ -]{0,63}$/i.test(installationName)) {
    throw new Error("installation name must be 1-64 characters (letters, digits, spaces, . _ -)");
  }
  const prefix = resolveCortexCommand({ env, resolveOnPath });
  const command = [
    ...prefix,
    "agents",
    "connect",
    url.toString(),
    "--name",
    installationName,
    "--wait",
    String(waitSeconds),
    ...(apply ? ["--apply"] : []),
    ...(canary ? ["--canary"] : []),
  ];
  const result = await exec(command[0], command.slice(1));
  if (result.code !== 0) {
    const detail = (result.stderr || result.stdout).trim();
    throw new Error(`cortex apply failed (exit ${result.code})${detail ? `: ${detail}` : ""}`);
  }
  const status = parseCliJson(result.stdout);
  return { ...interpretApply(status), command };
}
