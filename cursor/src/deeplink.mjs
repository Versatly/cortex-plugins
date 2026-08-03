/**
 * Cursor one-click MCP install deeplink for the Cortex remote MCP server.
 *
 * Cursor's deeplink format is:
 *   cursor://anysphere.cursor-deeplink/mcp/install?name=<name>&config=<base64 JSON>
 * where the JSON is the server entry that would live under `mcpServers.<name>`
 * in mcp.json.
 */

/** Canonical Cortex remote MCP endpoint (streamable HTTP, OAuth 2.1). */
export const CORTEX_MCP_URL = "https://cortex.versatlyai.com/api/mcp";

/** Server key used in mcp.json and in the deeplink. */
export const SERVER_NAME = "cortex";

const DEEPLINK_PREFIX = "cursor://anysphere.cursor-deeplink/mcp/install";

/**
 * Build the `mcpServers` entry for Cortex. Remote streamable-HTTP servers
 * need only a `url`; Cursor handles the OAuth 2.1 flow (discovery, dynamic
 * client registration, PKCE) natively.
 *
 * @param {{ url?: string }} [options]
 * @returns {{ url: string }}
 */
export function buildServerConfig({ url = CORTEX_MCP_URL } = {}) {
  const parsed = new URL(url);
  if (parsed.protocol !== "https:") {
    throw new Error(`Cortex MCP server URL must be https, got ${parsed.protocol}`);
  }
  return { url: parsed.toString() };
}

/**
 * Build the one-click Cursor install deeplink.
 *
 * @param {{ name?: string, url?: string }} [options]
 * @returns {string}
 */
export function buildDeeplink({ name = SERVER_NAME, url = CORTEX_MCP_URL } = {}) {
  if (!/^[a-z0-9][a-z0-9_-]*$/i.test(name)) {
    throw new Error(`invalid MCP server name: ${JSON.stringify(name)}`);
  }
  const config = Buffer.from(JSON.stringify(buildServerConfig({ url }))).toString("base64");
  return `${DEEPLINK_PREFIX}?name=${name}&config=${config}`;
}

/**
 * Decode the config portion of a Cursor MCP install deeplink (used in tests
 * and for sanity-checking published links).
 *
 * @param {string} deeplink
 * @returns {{ name: string, config: unknown }}
 */
export function decodeDeeplink(deeplink) {
  const parsed = new URL(deeplink);
  if (`${parsed.protocol}//${parsed.host}${parsed.pathname}` !== DEEPLINK_PREFIX) {
    throw new Error(`not a Cursor MCP install deeplink: ${deeplink}`);
  }
  const name = parsed.searchParams.get("name");
  const config = parsed.searchParams.get("config");
  if (!name || !config) {
    throw new Error("deeplink is missing name or config");
  }
  return { name, config: JSON.parse(Buffer.from(config, "base64").toString("utf8")) };
}
