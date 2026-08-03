/**
 * Transport-level JSON-RPC bridge: every message received on the local
 * (stdio) transport is forwarded verbatim to the remote (streamable HTTP)
 * transport and vice versa. Closing either side closes the other.
 */

/**
 * @typedef {{
 *   start: () => Promise<void>,
 *   send: (message: unknown) => Promise<void>,
 *   close: () => Promise<void>,
 *   onmessage?: (message: unknown) => void,
 *   onerror?: (error: Error) => void,
 *   onclose?: () => void,
 * }} Transport
 */

/**
 * Wire the two transports together and start them. Returns a promise that
 * resolves when either side closes, plus a `close` to tear both down.
 *
 * @param {Transport} local
 * @param {Transport} remote
 * @param {{ onError?: (side: "local" | "remote", error: Error) => void }} [hooks]
 * @returns {Promise<{ closed: Promise<"local" | "remote">, close: () => Promise<void> }>}
 */
export async function bridgeTransports(local, remote, { onError } = {}) {
  /** @type {(side: "local" | "remote") => void} */
  let resolveClosed;
  const closed = new Promise((resolve) => {
    resolveClosed = resolve;
  });
  let closing = false;

  const close = async () => {
    if (closing) return;
    closing = true;
    await Promise.allSettled([local.close(), remote.close()]);
  };

  local.onmessage = (message) => {
    remote.send(message).catch((error) => {
      onError?.("remote", error);
    });
  };
  remote.onmessage = (message) => {
    local.send(message).catch((error) => {
      onError?.("local", error);
    });
  };
  local.onerror = (error) => onError?.("local", error);
  remote.onerror = (error) => onError?.("remote", error);
  local.onclose = () => {
    resolveClosed("local");
    void close();
  };
  remote.onclose = () => {
    resolveClosed("remote");
    void close();
  };

  // Start the remote first so the local side never sees a half-open bridge.
  await remote.start();
  await local.start();

  return { closed, close };
}
