import assert from "node:assert/strict";
import { test } from "node:test";

import { startCallbackServer } from "../src/callback-server.mjs";

test("delivers the code after state validation", async () => {
  const server = await startCallbackServer({
    port: 0,
    validateState: (state) => state === "expected-state",
  });
  try {
    const response = await fetch(`${server.url}?code=the-code&state=expected-state`);
    assert.equal(response.status, 200);
    assert.match(await response.text(), /close this tab/);
    assert.equal(await server.waitForCode(), "the-code");
  } finally {
    await server.close();
  }
});

test("rejects a state mismatch and keeps waiting", async () => {
  const server = await startCallbackServer({
    port: 0,
    validateState: (state) => state === "right",
  });
  try {
    const bad = await fetch(`${server.url}?code=stolen&state=wrong`);
    assert.equal(bad.status, 400);
    const good = await fetch(`${server.url}?code=legit&state=right`);
    assert.equal(good.status, 200);
    assert.equal(await server.waitForCode(), "legit");
  } finally {
    await server.close();
  }
});

test("missing code and unknown paths are 4xx", async () => {
  const server = await startCallbackServer({ port: 0 });
  try {
    assert.equal((await fetch(`${server.url}?state=x`)).status, 400);
    assert.equal((await fetch(new URL("/other", server.url))).status, 404);
  } finally {
    await server.close();
  }
});

test("provider error responses reject waitForCode", async () => {
  const server = await startCallbackServer({ port: 0 });
  try {
    const response = await fetch(`${server.url}?error=access_denied&error_description=nope`);
    assert.equal(response.status, 400);
    await assert.rejects(() => server.waitForCode(), { message: /access_denied.*nope/ });
  } finally {
    await server.close();
  }
});

test("only the first valid code wins", async () => {
  const server = await startCallbackServer({ port: 0 });
  try {
    await fetch(`${server.url}?code=first`);
    await fetch(`${server.url}?code=second`);
    assert.equal(await server.waitForCode(), "first");
  } finally {
    await server.close();
  }
});
