/**
 * Proxy orchestration: authorize against the Cortex MCP server (OAuth 2.1,
 * dynamic client registration, PKCE — all driven by the official MCP SDK),
 * then bridge a local stdio server transport to the remote streamable-HTTP
 * transport. All external effects are injectable for tests.
 */
import { bridgeTransports } from "./bridge.mjs";
import { startCallbackServer } from "./callback-server.mjs";
import { CortexOAuthProvider } from "./oauth-provider.mjs";
import { openBrowser } from "./open-browser.mjs";
import { TokenStore } from "./token-store.mjs";

/** @returns {Promise<Record<string, any>>} lazily loaded SDK pieces */
async function loadSdk() {
  const [{ auth }, { StreamableHTTPClientTransport }, { StdioServerTransport }] =
    await Promise.all([
      import("@modelcontextprotocol/sdk/client/auth.js"),
      import("@modelcontextprotocol/sdk/client/streamableHttp.js"),
      import("@modelcontextprotocol/sdk/server/stdio.js"),
    ]);
  return { auth, StreamableHTTPClientTransport, StdioServerTransport };
}

/**
 * Ensure the provider holds valid tokens, running the browser authorization
 * flow if needed. Returns after `auth` reports AUTHORIZED.
 *
 * @param {{
 *   serverUrl: string,
 *   provider: CortexOAuthProvider,
 *   authFn: (provider: any, options: any) => Promise<string>,
 *   startCallback: () => Promise<{ waitForCode: () => Promise<string>, close: () => Promise<void> }>,
 *   log: (message: string) => void,
 * }} options
 */
export async function ensureAuthorized({ serverUrl, provider, authFn, startCallback, log }) {
  let result = await authFn(provider, { serverUrl });
  if (result === "AUTHORIZED") return;
  if (result !== "REDIRECT") {
    throw new Error(`unexpected authorization result: ${result}`);
  }
  // `authFn` already invoked provider.redirectToAuthorization(), which started
  // the callback server (see runProxy) and surfaced the URL to the user.
  const callback = await pendingCallback(provider);
  try {
    const code = await callback.waitForCode();
    result = await authFn(provider, { serverUrl, authorizationCode: code });
    if (result !== "AUTHORIZED") {
      throw new Error(`authorization did not complete: ${result}`);
    }
    log("authorization complete; tokens stored with owner-only permissions");
  } finally {
    await callback.close();
  }

  /** @param {any} providerWithCallback */
  function pendingCallback(providerWithCallback) {
    if (!providerWithCallback.pendingCallbackServer) {
      throw new Error("authorization redirect was requested but no callback server started");
    }
    return providerWithCallback.pendingCallbackServer;
  }
}

/**
 * Run the proxy until stdin closes or the remote side terminates.
 *
 * @param {{ url: string, callbackPort: number, storageDir: string }} config
 * @param {{
 *   authFn?: (provider: any, options: any) => Promise<string>,
 *   createRemoteTransport?: (url: string, provider: any) => any,
 *   createLocalTransport?: () => any,
 *   startCallback?: typeof startCallbackServer,
 *   openBrowserFn?: typeof openBrowser,
 *   log?: (message: string) => void,
 * }} [deps]
 * @returns {Promise<"local" | "remote">} which side closed first
 */
export async function runProxy(config, deps = {}) {
  const log = deps.log ?? ((message) => console.error(`[cortex-codex-proxy] ${message}`));
  const startCallback = deps.startCallback ?? startCallbackServer;
  const openBrowserFn = deps.openBrowserFn ?? openBrowser;

  const sdk =
    deps.authFn && deps.createRemoteTransport && deps.createLocalTransport
      ? undefined
      : await loadSdk();
  const authFn = deps.authFn ?? sdk?.auth;
  const createRemoteTransport =
    deps.createRemoteTransport ??
    ((url, provider) =>
      new sdk.StreamableHTTPClientTransport(new URL(url), { authProvider: provider }));
  const createLocalTransport = deps.createLocalTransport ?? (() => new sdk.StdioServerTransport());

  const store = new TokenStore({ baseDir: config.storageDir, serverUrl: config.url });
  const callbackUrl = `http://127.0.0.1:${config.callbackPort}/callback`;

  const provider = new CortexOAuthProvider({
    store,
    callbackUrl,
    onRedirect: async (authorizationUrl) => {
      // Start the loopback receiver before the user can be redirected to it.
      provider.pendingCallbackServer = await startCallback({
        port: config.callbackPort,
        validateState: async (state) => {
          const expected = await provider.expectedState();
          return expected !== undefined && state === expected;
        },
      });
      log("authorization required — complete the sign-in in your browser:");
      log(String(authorizationUrl));
      openBrowserFn(String(authorizationUrl));
    },
  });

  await ensureAuthorized({ serverUrl: config.url, provider, authFn, startCallback, log });

  const remote = createRemoteTransport(config.url, provider);
  const local = createLocalTransport();
  const { closed } = await bridgeTransports(local, remote, {
    onError: (side, error) => log(`${side} transport error: ${error.message}`),
  });
  log(`connected to ${config.url}; proxying stdio`);
  return closed;
}
