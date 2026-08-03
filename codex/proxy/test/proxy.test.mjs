import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

import { runProxy } from "../src/proxy.mjs";

function makeFakeTransport() {
  return {
    started: false,
    /** @type {unknown[]} */
    sent: [],
    onmessage: undefined,
    onerror: undefined,
    onclose: undefined,
    async start() {
      this.started = true;
    },
    async send(message) {
      this.sent.push(message);
    },
    async close() {
      this.onclose?.();
    },
  };
}

async function makeConfig() {
  return {
    url: "https://cortex.versatlyai.com/api/mcp",
    callbackPort: 52780,
    storageDir: await mkdtemp(path.join(os.tmpdir(), "cortex-proxy-run-")),
  };
}

/**
 * Wait until the bridge is wired. bridgeTransports attaches onclose before
 * start(), so `started` implies the close handler is live — closing any
 * earlier races the auth flow's real fs/microtask work and the close is lost.
 * @param {() => boolean} predicate
 */
async function until(predicate, timeoutMs = 5_000) {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) throw new Error("condition not met in time");
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

test("already-authorized: bridges immediately without a callback server", async () => {
  const config = await makeConfig();
  const local = makeFakeTransport();
  const remote = makeFakeTransport();
  /** @type {string[]} */
  const authCalls = [];

  const run = runProxy(config, {
    authFn: async (_provider, options) => {
      authCalls.push(options.authorizationCode ? "exchange" : "check");
      return "AUTHORIZED";
    },
    createRemoteTransport: (url, provider) => {
      assert.equal(url, config.url);
      assert.ok(provider);
      return remote;
    },
    createLocalTransport: () => local,
    startCallback: async () => {
      throw new Error("callback server must not start when already authorized");
    },
    log: () => {},
  });

  // Wait for the bridge to come up, then close from the local (stdin) side.
  await until(() => local.started && remote.started);
  await local.close();
  assert.equal(await run, "local");
  assert.deepEqual(authCalls, ["check"]);
});

test("redirect flow: starts callback, exchanges the code, then bridges", async () => {
  const config = await makeConfig();
  const local = makeFakeTransport();
  const remote = makeFakeTransport();
  /** @type {string[]} */
  const events = [];
  let callbackClosed = false;

  const run = runProxy(config, {
    authFn: async (provider, options) => {
      if (!options.authorizationCode) {
        events.push("check");
        // Simulate the SDK: no tokens -> build an authorization URL and hand
        // it to the provider, then report REDIRECT.
        await provider.state();
        await provider.redirectToAuthorization(new URL("https://auth.example/authorize"));
        return "REDIRECT";
      }
      events.push(`exchange:${options.authorizationCode}`);
      return "AUTHORIZED";
    },
    createRemoteTransport: () => remote,
    createLocalTransport: () => local,
    startCallback: async ({ port, validateState }) => {
      events.push(`callback-start:${port}`);
      assert.equal(await validateState("not-the-state"), false);
      return {
        url: `http://127.0.0.1:${port}/callback`,
        waitForCode: async () => "auth-code-123",
        close: async () => {
          callbackClosed = true;
        },
      };
    },
    openBrowserFn: (url) => {
      events.push(`browser:${new URL(url).host}`);
      return true;
    },
    log: () => {},
  });

  await until(() => local.started && remote.started);
  await local.close();
  assert.equal(await run, "local");
  assert.deepEqual(events, [
    "check",
    "callback-start:52780",
    "browser:auth.example",
    "exchange:auth-code-123",
  ]);
  assert.equal(callbackClosed, true);
});

test("failed exchange aborts before any transport starts", async () => {
  const config = await makeConfig();
  let transportsCreated = 0;

  await assert.rejects(
    runProxy(config, {
      authFn: async (provider, options) => {
        if (!options.authorizationCode) {
          await provider.redirectToAuthorization(new URL("https://auth.example/authorize"));
          return "REDIRECT";
        }
        return "REDIRECT"; // exchange did not complete
      },
      createRemoteTransport: () => {
        transportsCreated += 1;
        return makeFakeTransport();
      },
      createLocalTransport: () => {
        transportsCreated += 1;
        return makeFakeTransport();
      },
      startCallback: async () => ({
        url: "http://127.0.0.1:52780/callback",
        waitForCode: async () => "code",
        close: async () => {},
      }),
      openBrowserFn: () => true,
      log: () => {},
    }),
    { message: /authorization did not complete/ },
  );
  assert.equal(transportsCreated, 0);
});

test("state validation uses the persisted provider state", async () => {
  const config = await makeConfig();
  const local = makeFakeTransport();
  const remote = makeFakeTransport();
  /** @type {(state: string | null) => Promise<boolean>} */
  let capturedValidate = async () => false;
  /** @type {string | undefined} */
  let issuedState;

  const run = runProxy(config, {
    authFn: async (provider, options) => {
      if (!options.authorizationCode) {
        issuedState = await provider.state();
        await provider.redirectToAuthorization(new URL("https://auth.example/authorize"));
        return "REDIRECT";
      }
      return "AUTHORIZED";
    },
    createRemoteTransport: () => remote,
    createLocalTransport: () => local,
    startCallback: async ({ validateState }) => {
      capturedValidate = validateState;
      return {
        url: "http://127.0.0.1:52780/callback",
        waitForCode: async () => "code",
        close: async () => {},
      };
    },
    openBrowserFn: () => true,
    log: () => {},
  });

  await until(() => issuedState !== undefined && capturedValidate !== undefined);
  assert.ok(issuedState);
  assert.equal(await capturedValidate(issuedState), true);
  assert.equal(await capturedValidate("forged"), false);
  assert.equal(await capturedValidate(null), false);
  await until(() => local.started && remote.started);
  await local.close();
  assert.equal(await run, "local");
});
