import assert from "node:assert/strict";
import { test } from "node:test";

import {
  CORTEX_MCP_URL,
  SERVER_NAME,
  buildDeeplink,
  buildServerConfig,
  decodeDeeplink,
} from "../src/deeplink.mjs";

test("buildServerConfig returns only the streamable HTTP URL", () => {
  assert.deepEqual(buildServerConfig(), { url: "https://cortex.versatlyai.com/api/mcp" });
});

test("buildServerConfig rejects non-https URLs", () => {
  assert.throws(() => buildServerConfig({ url: "http://cortex.versatlyai.com/api/mcp" }), {
    message: /must be https/,
  });
});

test("deeplink matches the published one-click link exactly", () => {
  assert.equal(
    buildDeeplink(),
    "cursor://anysphere.cursor-deeplink/mcp/install?name=cortex&config=eyJ1cmwiOiJodHRwczovL2NvcnRleC52ZXJzYXRseWFpLmNvbS9hcGkvbWNwIn0=",
  );
});

test("deeplink round-trips through decode", () => {
  const { name, config } = decodeDeeplink(buildDeeplink());
  assert.equal(name, SERVER_NAME);
  assert.deepEqual(config, { url: CORTEX_MCP_URL });
});

test("deeplink rejects invalid server names", () => {
  assert.throws(() => buildDeeplink({ name: "bad name!" }), { message: /invalid MCP server name/ });
});

test("decodeDeeplink rejects foreign links", () => {
  assert.throws(() => decodeDeeplink("https://example.com/?name=x&config=e30="), {
    message: /not a Cursor MCP install deeplink/,
  });
});
