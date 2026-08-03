/**
 * Minimal loopback HTTP server that receives the OAuth authorization-code
 * redirect. Resolves exactly once with the code after (optional) state
 * validation; every other request gets a 4xx.
 */
import http from "node:http";

const SUCCESS_PAGE = `<!doctype html>
<html><head><meta charset="utf-8"><title>Cortex</title></head>
<body style="font-family: system-ui; margin: 4rem auto; max-width: 32rem;">
<h1>Signed in</h1>
<p>Cortex authorized this proxy. You can close this tab and return to Codex.</p>
</body></html>`;

/**
 * @param {{
 *   port: number,
 *   host?: string,
 *   path?: string,
 *   validateState?: (state: string | null) => boolean | Promise<boolean>,
 * }} options
 * @returns {Promise<{ url: string, waitForCode: () => Promise<string>, close: () => Promise<void> }>}
 */
export async function startCallbackServer({
  port,
  host = "127.0.0.1",
  path = "/callback",
  validateState,
}) {
  /** @type {(code: string) => void} */
  let resolveCode;
  /** @type {(error: Error) => void} */
  let rejectCode;
  const codePromise = new Promise((resolve, reject) => {
    resolveCode = resolve;
    rejectCode = reject;
  });
  // The provider can redirect with an error before any caller has called
  // waitForCode(). Without a pre-attached handler that rejection is
  // "unhandled" and crashes the process; this no-op keeps the rejection
  // parked until waitForCode() observes it.
  codePromise.catch(() => {});
  let settled = false;

  const server = http.createServer(async (request, response) => {
    try {
      const requestUrl = new URL(request.url ?? "/", `http://${host}:${port}`);
      if (request.method !== "GET" || requestUrl.pathname !== path) {
        response.writeHead(404, { "content-type": "text/plain" }).end("not found");
        return;
      }
      const oauthError = requestUrl.searchParams.get("error");
      if (oauthError) {
        response
          .writeHead(400, { "content-type": "text/plain" })
          .end(`authorization failed: ${oauthError}`);
        if (!settled) {
          settled = true;
          const description = requestUrl.searchParams.get("error_description");
          rejectCode(new Error(`authorization failed: ${oauthError}${description ? ` (${description})` : ""}`));
        }
        return;
      }
      const code = requestUrl.searchParams.get("code");
      const state = requestUrl.searchParams.get("state");
      if (!code) {
        response.writeHead(400, { "content-type": "text/plain" }).end("missing code");
        return;
      }
      if (validateState && !(await validateState(state))) {
        response.writeHead(400, { "content-type": "text/plain" }).end("state mismatch");
        return;
      }
      response.writeHead(200, { "content-type": "text/html" }).end(SUCCESS_PAGE);
      if (!settled) {
        settled = true;
        resolveCode(code);
      }
    } catch (error) {
      response.writeHead(500, { "content-type": "text/plain" }).end("internal error");
      if (!settled) {
        settled = true;
        rejectCode(/** @type {Error} */ (error));
      }
    }
  });

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => resolve(undefined));
  });
  const address = /** @type {import("node:net").AddressInfo} */ (server.address());

  return {
    url: `http://${host}:${address.port}${path}`,
    waitForCode: () => codePromise,
    close: () =>
      new Promise((resolve) => {
        settled = true;
        server.close(() => resolve(undefined));
        // Do not keep the process alive for lingering keep-alive sockets.
        server.closeAllConnections?.();
      }),
  };
}
