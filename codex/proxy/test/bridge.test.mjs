import assert from "node:assert/strict";
import { test } from "node:test";

import { bridgeTransports } from "../src/bridge.mjs";

function makeFakeTransport(name) {
  const transport = {
    name,
    started: false,
    closedCount: 0,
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
      this.closedCount += 1;
      this.onclose?.();
    },
    /** Simulate an inbound message from this transport's peer. */
    receive(message) {
      this.onmessage?.(message);
    },
  };
  return transport;
}

test("messages flow both ways verbatim", async () => {
  const local = makeFakeTransport("local");
  const remote = makeFakeTransport("remote");
  await bridgeTransports(local, remote);

  assert.equal(local.started, true);
  assert.equal(remote.started, true);

  const request = { jsonrpc: "2.0", id: 1, method: "tools/list" };
  local.receive(request);
  await Promise.resolve();
  assert.deepEqual(remote.sent, [request]);

  const response = { jsonrpc: "2.0", id: 1, result: { tools: [] } };
  remote.receive(response);
  await Promise.resolve();
  assert.deepEqual(local.sent, [response]);
});

test("closing the local side closes the remote and resolves closed=local", async () => {
  const local = makeFakeTransport("local");
  const remote = makeFakeTransport("remote");
  const { closed } = await bridgeTransports(local, remote);
  await local.close();
  assert.equal(await closed, "local");
  assert.ok(remote.closedCount >= 1);
});

test("closing the remote side closes the local and resolves closed=remote", async () => {
  const local = makeFakeTransport("local");
  const remote = makeFakeTransport("remote");
  const { closed } = await bridgeTransports(local, remote);
  await remote.close();
  assert.equal(await closed, "remote");
  assert.ok(local.closedCount >= 1);
});

test("send failures are reported through onError, not thrown", async () => {
  const local = makeFakeTransport("local");
  const remote = makeFakeTransport("remote");
  remote.send = async () => {
    throw new Error("boom");
  };
  /** @type {Array<[string, string]>} */
  const errors = [];
  await bridgeTransports(local, remote, {
    onError: (side, error) => errors.push([side, error.message]),
  });
  local.receive({ jsonrpc: "2.0", method: "ping" });
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(errors, [["remote", "boom"]]);
});

test("explicit close tears down both transports once", async () => {
  const local = makeFakeTransport("local");
  const remote = makeFakeTransport("remote");
  const { close } = await bridgeTransports(local, remote);
  await close();
  assert.ok(local.closedCount >= 1);
  assert.ok(remote.closedCount >= 1);
});
