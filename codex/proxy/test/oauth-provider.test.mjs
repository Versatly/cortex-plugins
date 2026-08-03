import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

import { CortexOAuthProvider } from "../src/oauth-provider.mjs";
import { TokenStore } from "../src/token-store.mjs";

async function makeProvider(onRedirect = async () => {}) {
  const baseDir = await mkdtemp(path.join(os.tmpdir(), "cortex-proxy-oauth-"));
  const store = new TokenStore({ baseDir, serverUrl: "https://cortex.versatlyai.com/api/mcp" });
  return new CortexOAuthProvider({
    store,
    callbackUrl: "http://127.0.0.1:52780/callback",
    onRedirect,
  });
}

test("client metadata declares a public PKCE client with DCR-compatible fields", async () => {
  const provider = await makeProvider();
  assert.deepEqual(provider.clientMetadata, {
    client_name: "Cortex Codex proxy",
    redirect_uris: ["http://127.0.0.1:52780/callback"],
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    token_endpoint_auth_method: "none",
  });
  assert.equal(provider.redirectUrl, "http://127.0.0.1:52780/callback");
});

test("state is random, persisted, and verifiable", async () => {
  const provider = await makeProvider();
  const state = await provider.state();
  assert.match(state, /^[A-Za-z0-9_-]{20,}$/);
  assert.equal(await provider.expectedState(), state);
  const next = await provider.state();
  assert.notEqual(next, state);
  assert.equal(await provider.expectedState(), next);
});

test("client information and tokens persist across provider instances", async () => {
  const baseDir = await mkdtemp(path.join(os.tmpdir(), "cortex-proxy-oauth-"));
  const makeStore = () =>
    new TokenStore({ baseDir, serverUrl: "https://cortex.versatlyai.com/api/mcp" });
  const first = new CortexOAuthProvider({
    store: makeStore(),
    callbackUrl: "http://127.0.0.1:52780/callback",
    onRedirect: async () => {},
  });
  await first.saveClientInformation({ client_id: "dcr-client-id" });
  await first.saveTokens({ access_token: "example-token", token_type: "Bearer" });

  const second = new CortexOAuthProvider({
    store: makeStore(),
    callbackUrl: "http://127.0.0.1:52780/callback",
    onRedirect: async () => {},
  });
  assert.deepEqual(await second.clientInformation(), { client_id: "dcr-client-id" });
  assert.deepEqual(await second.tokens(), { access_token: "example-token", token_type: "Bearer" });
});

test("code verifier round-trips and errors when absent", async () => {
  const provider = await makeProvider();
  await assert.rejects(() => provider.codeVerifier(), { message: /no PKCE code verifier/ });
  await provider.saveCodeVerifier("verifier-value");
  assert.equal(await provider.codeVerifier(), "verifier-value");
});

test("redirectToAuthorization delegates to the injected handler", async () => {
  /** @type {URL[]} */
  const seen = [];
  const provider = await makeProvider(async (url) => {
    seen.push(url);
  });
  await provider.redirectToAuthorization(new URL("https://auth.example/authorize?state=x"));
  assert.equal(seen.length, 1);
  assert.equal(seen[0].host, "auth.example");
});

test("invalidateCredentials scopes", async () => {
  const provider = await makeProvider();
  await provider.saveTokens({ access_token: "t" });
  await provider.saveClientInformation({ client_id: "c" });
  await provider.saveCodeVerifier("v");

  await provider.invalidateCredentials("tokens");
  assert.equal(await provider.tokens(), undefined);
  assert.deepEqual(await provider.clientInformation(), { client_id: "c" });

  await provider.invalidateCredentials("all");
  assert.equal(await provider.clientInformation(), undefined);
  await assert.rejects(() => provider.invalidateCredentials(/** @type {any} */ ("bogus")), {
    message: /unknown credential scope/,
  });
});
