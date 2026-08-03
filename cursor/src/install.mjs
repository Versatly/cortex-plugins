/**
 * Merge the Cortex server entry into a Cursor `mcp.json` file, preserving any
 * existing servers. Never touches other keys and never overwrites an existing
 * differing `cortex` entry unless `force` is set.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { SERVER_NAME, buildServerConfig } from "./deeplink.mjs";

/**
 * @param {string | undefined} existingText Current mcp.json content, if any.
 * @param {{ name?: string, url?: string, force?: boolean }} [options]
 * @returns {{ text: string, changed: boolean }}
 */
export function mergeMcpJson(existingText, { name = SERVER_NAME, url, force = false } = {}) {
  /** @type {Record<string, any>} */
  let document = {};
  if (existingText !== undefined && existingText.trim() !== "") {
    try {
      document = JSON.parse(existingText);
    } catch (error) {
      throw new Error(`existing mcp.json is not valid JSON: ${/** @type {Error} */ (error).message}`);
    }
    if (document === null || typeof document !== "object" || Array.isArray(document)) {
      throw new Error("existing mcp.json must contain a JSON object");
    }
  }
  const servers = document.mcpServers ?? {};
  if (servers === null || typeof servers !== "object" || Array.isArray(servers)) {
    throw new Error("existing mcp.json has a non-object mcpServers field");
  }
  const desired = buildServerConfig({ url });
  const current = servers[name];
  if (current !== undefined && JSON.stringify(current) !== JSON.stringify(desired) && !force) {
    throw new Error(
      `mcp.json already defines a different "${name}" server; rerun with --force to replace it`,
    );
  }
  const changed = JSON.stringify(current) !== JSON.stringify(desired);
  document.mcpServers = { ...servers, [name]: desired };
  return { text: `${JSON.stringify(document, null, 2)}\n`, changed };
}

/**
 * Install the Cortex entry into `<baseDir>/.cursor/mcp.json`.
 *
 * @param {{ baseDir: string, name?: string, url?: string, force?: boolean }} options
 * @returns {Promise<{ path: string, changed: boolean }>}
 */
export async function installToMcpJson({ baseDir, name, url, force }) {
  const dir = path.join(baseDir, ".cursor");
  const file = path.join(dir, "mcp.json");
  /** @type {string | undefined} */
  let existing;
  try {
    existing = await readFile(file, "utf8");
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error).code !== "ENOENT") throw error;
  }
  const { text, changed } = mergeMcpJson(existing, { name, url, force });
  if (changed) {
    await mkdir(dir, { recursive: true });
    await writeFile(file, text, "utf8");
  }
  return { path: file, changed };
}
