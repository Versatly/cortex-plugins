/**
 * Headless Cortex enrollment for the Hermes runtime, delegated to the
 * `cortex` CLI (`cortex agents connect <setup-url>` — the flow behind
 * `npx @versatly/cortex agents register`). The CLI generates a dedicated
 * key locally, stores it in an owner-only credential file, and never prints
 * the private key; this module only parses the CLI's JSON status output.
 */
import { spawn } from "node:child_process";

export const CORTEX_NPM_LAUNCHER = "@versatly/cortex";

/**
 * Resolve how to invoke the cortex CLI: an explicit override, a `cortex`
 * binary on PATH, or the zero-dependency npm launcher via npx.
 *
 * @param {{ env?: Record<string, string | undefined>, resolveOnPath?: (cmd: string) => string | undefined }} [options]
 * @returns {string[]} argv prefix
 */
export function resolveCortexCommand({ env = process.env, resolveOnPath = () => undefined } = {}) {
  const override = env.CORTEX_CLI?.trim();
  if (override) return [override];
  if (resolveOnPath("cortex")) return ["cortex"];
  return ["npx", "--yes", CORTEX_NPM_LAUNCHER];
}

/**
 * Default exec implementation: spawn without a shell, capture stdio.
 *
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

/**
 * Parse the last JSON object line emitted by the CLI.
 *
 * @param {string} stdout
 * @returns {Record<string, any>}
 */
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
        // fall through to the error below
      }
    }
  }
  throw new Error("cortex CLI did not emit a JSON status object");
}

/**
 * Interpret an enrollment status document for the Hermes runtime.
 *
 * @param {Record<string, any>} status
 * @returns {{
 *   state: "enrolled" | "awaiting_approval" | "provisioning" | "unknown",
 *   summary: string,
 *   status: Record<string, any>,
 * }}
 */
export function interpretEnrollment(status) {
  switch (status.status) {
    case "enrolled_connector_pending":
      return {
        state: "enrolled",
        summary:
          "Owner approval completed. The dedicated agent identity is enrolled and its private credentials remain local; Hermes configuration was not modified by the CLI.",
        status,
      };
    case "pending_approval":
      return {
        state: "awaiting_approval",
        summary: `Waiting for the workspace owner to approve this agent (safety code ${status.safety_code ?? "unknown"}). Ask the owner to compare the public key in Cortex Desktop or the Cortex web approval page, then rerun the same command — enrollment is safely resumable.`,
        status,
      };
    case "provisioning":
      return {
        state: "provisioning",
        summary:
          "The owner approved this agent; Cortex is provisioning its Bot grants. Rerun the same command to finish.",
        status,
      };
    default:
      return {
        state: "unknown",
        summary: `cortex CLI reported status ${JSON.stringify(status.status)}`,
        status,
      };
  }
}

/**
 * Run headless enrollment.
 *
 * @param {{
 *   setupUrl: string,
 *   installationName: string,
 *   waitSeconds?: number,
 *   env?: Record<string, string | undefined>,
 *   resolveOnPath?: (cmd: string) => string | undefined,
 *   exec?: typeof execCapture,
 * }} options
 * @returns {Promise<ReturnType<typeof interpretEnrollment> & { command: string[] }>}
 */
export async function runEnrollment({
  setupUrl,
  installationName,
  waitSeconds = 0,
  env,
  resolveOnPath,
  exec = execCapture,
}) {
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
  ];
  const result = await exec(command[0], command.slice(1));
  if (result.code !== 0) {
    const detail = (result.stderr || result.stdout).trim();
    throw new Error(`cortex enrollment failed (exit ${result.code})${detail ? `: ${detail}` : ""}`);
  }
  const status = parseCliJson(result.stdout);
  return { ...interpretEnrollment(status), command };
}
