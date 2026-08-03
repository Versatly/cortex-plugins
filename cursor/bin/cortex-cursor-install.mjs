#!/usr/bin/env node
/**
 * cortex-cursor-install — add the Cortex remote MCP server to Cursor.
 *
 *   cortex-cursor-install                 print the one-click deeplink + snippet
 *   cortex-cursor-install --project [dir] write <dir>/.cursor/mcp.json (default: cwd)
 *   cortex-cursor-install --global        write ~/.cursor/mcp.json
 *   cortex-cursor-install --force        replace an existing differing entry
 */
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

import { buildDeeplink, buildServerConfig, SERVER_NAME } from "../src/deeplink.mjs";
import { installToMcpJson } from "../src/install.mjs";

export async function main(argv = process.argv.slice(2)) {
  const args = [...argv];
  const force = args.includes("--force");
  const global = args.includes("--global");
  const projectIndex = args.indexOf("--project");

  if (args.includes("--help") || args.includes("-h")) {
    console.log(
      [
        "Usage: cortex-cursor-install [--project [dir] | --global] [--force]",
        "",
        "Without flags, prints the Cursor one-click deeplink and the mcp.json snippet.",
        "Auth is OAuth 2.1 with dynamic client registration — there are no API keys.",
      ].join("\n"),
    );
    return 0;
  }

  if (!global && projectIndex === -1) {
    console.log("One-click install (open in a browser or run `cursor` with it):\n");
    console.log(`  ${buildDeeplink()}\n`);
    console.log("Or merge this into .cursor/mcp.json:\n");
    console.log(
      JSON.stringify({ mcpServers: { [SERVER_NAME]: buildServerConfig() } }, null, 2),
    );
    console.log("\nCursor will open your browser for the OAuth sign-in on first use.");
    return 0;
  }

  const baseDir = global
    ? os.homedir()
    : path.resolve(args[projectIndex + 1] && !args[projectIndex + 1].startsWith("--")
        ? args[projectIndex + 1]
        : process.cwd());
  const { path: file, changed } = await installToMcpJson({ baseDir, force });
  console.log(changed ? `wrote ${file}` : `${file} already up to date`);
  console.log("Open Cursor -> Settings -> MCP and complete the OAuth sign-in when prompted.");
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then(
    (code) => process.exit(code),
    (error) => {
      console.error(`cortex-cursor-install failed: ${error.message}`);
      process.exit(1);
    },
  );
}
