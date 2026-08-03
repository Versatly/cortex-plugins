#!/usr/bin/env node
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

import { parseArgs, USAGE } from "../src/config.mjs";
import { runProxy } from "../src/proxy.mjs";

export async function main(argv = process.argv.slice(2)) {
  /** @type {ReturnType<typeof parseArgs>} */
  let config;
  try {
    config = parseArgs(argv);
  } catch (error) {
    console.error(`cortex-codex-proxy: ${/** @type {Error} */ (error).message}`);
    console.error(USAGE);
    return 2;
  }
  if (config.help) {
    console.log(USAGE);
    return 0;
  }
  const closedBy = await runProxy(config);
  return closedBy === "local" ? 0 : 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then(
    (code) => process.exit(code),
    (error) => {
      console.error(`cortex-codex-proxy failed: ${error.message}`);
      process.exit(1);
    },
  );
}
