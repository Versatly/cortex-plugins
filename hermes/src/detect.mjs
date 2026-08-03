/**
 * Hermes installation discovery.
 *
 * Mirrors the Cortex desktop discovery rules
 * (desktop/src-tauri/src/managed_agents/discovery/hermes.rs):
 *  - native root is `~/.hermes` (POSIX) or `%LOCALAPPDATA%\hermes` (Windows);
 *  - a configured HERMES_HOME inside the native root collapses to the native
 *    root; an active `<root>/profiles/<name>` home resolves to `<root>`;
 *    other custom roots are used as-is;
 *  - the `hermes-acp` executable is found on PATH first, then in the
 *    canonical virtualenv layouts `<root>/hermes-agent/{venv,.venv}/bin`
 *    (POSIX) or `...\{venv,.venv}\Scripts` (Windows);
 *  - profiles are immediate real directories (symlinks are never followed)
 *    under `<root>/profiles/` whose names start with a lowercase letter or
 *    digit and contain only lowercase letters, digits, `_`, `-` (max 64).
 */
import nodeFs from "node:fs";
import os from "node:os";
import path from "node:path";

/** @param {string} name @returns {boolean} */
export function validProfileName(name) {
  if (name.length === 0 || name.length > 64) return false;
  if (!/^[a-z0-9]/.test(name)) return false;
  return /^[a-z0-9][a-z0-9_-]*$/.test(name);
}

/**
 * @param {{ platform: string, homeDir: string, localAppData?: string }} options
 * @returns {string}
 */
export function nativeHermesRoot({ platform, homeDir, localAppData }) {
  if (platform === "win32") {
    return path.join(localAppData ?? path.join(homeDir, "AppData", "Local"), "hermes");
  }
  return path.join(homeDir, ".hermes");
}

/**
 * Mirror of Hermes' `get_default_hermes_root`.
 *
 * @param {string} nativeRoot
 * @param {string | undefined} configuredHome
 * @param {{ realpath?: (p: string) => string }} [options]
 * @returns {string}
 */
export function effectiveHermesRoot(nativeRoot, configuredHome, { realpath } = {}) {
  if (!configuredHome) return nativeRoot;
  const resolve = (candidate) => {
    try {
      return realpath ? realpath(candidate) : nodeFs.realpathSync(candidate);
    } catch {
      return path.resolve(candidate);
    }
  };
  const comparableNative = resolve(nativeRoot);
  const comparableConfigured = resolve(configuredHome);
  const relative = path.relative(comparableNative, comparableConfigured);
  if (relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative))) {
    return nativeRoot;
  }
  const parent = path.dirname(configuredHome);
  if (path.basename(parent) === "profiles") {
    return path.dirname(parent);
  }
  return configuredHome;
}

/**
 * @param {string} defaultRoot
 * @param {string | undefined} configuredHome
 * @param {string} platform
 * @returns {string[]}
 */
export function executableCandidates(defaultRoot, configuredHome, platform) {
  const roots = [defaultRoot];
  if (configuredHome && !roots.includes(configuredHome)) roots.push(configuredHome);
  const layouts =
    platform === "win32"
      ? [
          ["hermes-agent", "venv", "Scripts", "hermes-acp.exe"],
          ["hermes-agent", ".venv", "Scripts", "hermes-acp.exe"],
        ]
      : [
          ["hermes-agent", "venv", "bin", "hermes-acp"],
          ["hermes-agent", ".venv", "bin", "hermes-acp"],
        ];
  return roots.flatMap((root) => layouts.map((segments) => path.join(root, ...segments)));
}

/**
 * @param {string} file
 * @param {{ statSync: typeof nodeFs.statSync }} fs
 * @param {string} platform
 * @returns {boolean}
 */
function isExecutable(file, fs, platform) {
  try {
    const stats = fs.statSync(file);
    if (!stats.isFile()) return false;
    // Exec bits only exist on POSIX filesystems; when the target platform is
    // Windows — or the host is (tests simulating POSIX rules) — presence wins.
    if (platform === "win32" || process.platform === "win32") return true;
    return (stats.mode & 0o111) !== 0;
  } catch {
    return false;
  }
}

/**
 * @typedef {{ name: string, home: string }} HermesProfile
 * @typedef {{
 *   installed: boolean,
 *   executable: string | undefined,
 *   root: string,
 *   profiles: HermesProfile[],
 *   profilesError: string | undefined,
 * }} HermesDiscovery
 */

/**
 * @param {{
 *   platform?: string,
 *   homeDir?: string,
 *   env?: Record<string, string | undefined>,
 *   fs?: Pick<typeof nodeFs, "statSync" | "readdirSync" | "realpathSync">,
 *   resolveOnPath?: (command: string) => string | undefined,
 * }} [options]
 * @returns {HermesDiscovery}
 */
export function detectHermes({
  platform = process.platform,
  homeDir = os.homedir(),
  env = process.env,
  fs = nodeFs,
  resolveOnPath = () => undefined,
} = {}) {
  const configuredHome = env.HERMES_HOME?.trim() ? env.HERMES_HOME.trim() : undefined;
  const nativeRoot = nativeHermesRoot({
    platform,
    homeDir,
    localAppData: env.LOCALAPPDATA?.trim() ? env.LOCALAPPDATA.trim() : undefined,
  });
  const root = effectiveHermesRoot(nativeRoot, configuredHome, {
    realpath: fs.realpathSync ? (p) => fs.realpathSync(p) : undefined,
  });

  const onPath = resolveOnPath("hermes-acp");
  const executable =
    onPath && isExecutable(onPath, fs, platform)
      ? onPath
      : executableCandidates(root, configuredHome, platform).find((candidate) =>
          isExecutable(candidate, fs, platform),
        );

  const profilesRoot = path.join(root, "profiles");
  /** @type {HermesProfile[]} */
  const profiles = [];
  /** @type {string | undefined} */
  let profilesError;
  /** @type {nodeFs.Dirent[]} */
  let entries = [];
  try {
    entries = fs.readdirSync(profilesRoot, { withFileTypes: true });
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error).code !== "ENOENT") {
      profilesError = `Could not read Hermes profiles at ${profilesRoot}: ${
        /** @type {Error} */ (error).message
      }`;
    }
    entries = [];
  }
  const seen = new Set();
  for (const entry of entries) {
    // Never follow symlinks: a named profile is an immediate real directory.
    if (entry.isSymbolicLink() || !entry.isDirectory()) continue;
    if (!validProfileName(entry.name) || seen.has(entry.name)) continue;
    seen.add(entry.name);
    profiles.push({ name: entry.name, home: path.join(profilesRoot, entry.name) });
  }
  profiles.sort((left, right) => (left.name < right.name ? -1 : left.name > right.name ? 1 : 0));

  return {
    installed: executable !== undefined,
    executable,
    root,
    profiles,
    profilesError,
  };
}
