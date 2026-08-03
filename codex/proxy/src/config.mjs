/** CLI configuration for the Cortex Codex proxy. */
import os from "node:os";
import path from "node:path";

/** Canonical Cortex remote MCP endpoint. */
export const DEFAULT_URL = "https://cortex.versatlyai.com/api/mcp";

/** Fixed loopback port for the OAuth redirect (registered via DCR). */
export const DEFAULT_CALLBACK_PORT = 52780;

/** @returns {string} */
export function defaultStorageDir() {
  return path.join(os.homedir(), ".cortex", "codex-proxy");
}

export const USAGE = `Usage: cortex-codex-proxy [options]

stdio <-> streamable-HTTP MCP proxy for the Cortex remote server.

Options:
  --url <url>            MCP server URL (default: ${DEFAULT_URL})
  --callback-port <n>    loopback port for the OAuth redirect (default: ${DEFAULT_CALLBACK_PORT})
  --storage-dir <dir>    token storage directory (default: ~/.cortex/codex-proxy)
  --help, -h             show this help

Auth is OAuth 2.1 with dynamic client registration — there are no API keys.
Tokens are stored under the storage directory with owner-only permissions.`;

/**
 * @param {string[]} argv
 * @returns {{ url: string, callbackPort: number, storageDir: string, help: boolean }}
 */
export function parseArgs(argv) {
  const config = {
    url: DEFAULT_URL,
    callbackPort: DEFAULT_CALLBACK_PORT,
    storageDir: defaultStorageDir(),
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
    switch (arg) {
      case "--url":
        config.url = next();
        break;
      case "--callback-port": {
        const port = Number(next());
        if (!Number.isInteger(port) || port < 1 || port > 65535) {
          throw new Error(`--callback-port must be an integer between 1 and 65535`);
        }
        config.callbackPort = port;
        break;
      }
      case "--storage-dir":
        config.storageDir = path.resolve(next());
        break;
      case "--help":
      case "-h":
        config.help = true;
        break;
      default:
        throw new Error(`unknown option: ${arg}`);
    }
  }
  const parsed = new URL(config.url);
  const isLoopback = parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
  if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && isLoopback)) {
    throw new Error("--url must be https (http is allowed only for localhost testing)");
  }
  return config;
}
