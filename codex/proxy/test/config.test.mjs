import assert from "node:assert/strict";
import { test } from "node:test";

import { DEFAULT_CALLBACK_PORT, DEFAULT_URL, parseArgs } from "../src/config.mjs";

test("defaults", () => {
  const config = parseArgs([]);
  assert.equal(config.url, DEFAULT_URL);
  assert.equal(config.url, "https://cortex.versatlyai.com/api/mcp");
  assert.equal(config.callbackPort, DEFAULT_CALLBACK_PORT);
  assert.equal(config.help, false);
  assert.ok(config.storageDir.length > 0);
});

test("overrides", () => {
  const config = parseArgs([
    "--url",
    "https://staging.example.com/api/mcp",
    "--callback-port",
    "4000",
    "--storage-dir",
    "store",
  ]);
  assert.equal(config.url, "https://staging.example.com/api/mcp");
  assert.equal(config.callbackPort, 4000);
  assert.ok(config.storageDir.endsWith("store"));
});

test("http is only allowed for localhost", () => {
  assert.throws(() => parseArgs(["--url", "http://example.com/mcp"]), { message: /must be https/ });
  assert.equal(parseArgs(["--url", "http://127.0.0.1:3000/mcp"]).url, "http://127.0.0.1:3000/mcp");
});

test("rejects bad ports, unknown flags, and missing values", () => {
  assert.throws(() => parseArgs(["--callback-port", "0"]), { message: /between 1 and 65535/ });
  assert.throws(() => parseArgs(["--callback-port", "abc"]), { message: /between 1 and 65535/ });
  assert.throws(() => parseArgs(["--frobnicate"]), { message: /unknown option/ });
  assert.throws(() => parseArgs(["--url"]), { message: /requires a value/ });
});

test("--help short-circuits", () => {
  assert.equal(parseArgs(["--help"]).help, true);
  assert.equal(parseArgs(["-h"]).help, true);
});
