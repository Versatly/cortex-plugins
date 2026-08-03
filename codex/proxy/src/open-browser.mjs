/** Best-effort cross-platform browser opener. Failure is non-fatal. */
import { spawn } from "node:child_process";

/**
 * @param {string} url
 * @param {{ platform?: NodeJS.Platform, spawnFn?: typeof spawn }} [options]
 * @returns {boolean} whether a launcher process was spawned
 */
export function openBrowser(url, { platform = process.platform, spawnFn = spawn } = {}) {
  /** @type {[string, string[]]} */
  let command;
  if (platform === "win32") {
    // rundll32 takes the URL as a plain argument, so `&` in query strings is safe.
    command = ["rundll32", ["url.dll,FileProtocolHandler", url]];
  } else if (platform === "darwin") {
    command = ["open", [url]];
  } else {
    command = ["xdg-open", [url]];
  }
  try {
    const child = spawnFn(command[0], command[1], { stdio: "ignore", detached: true });
    child.on?.("error", () => {});
    child.unref?.();
    return true;
  } catch {
    return false;
  }
}
