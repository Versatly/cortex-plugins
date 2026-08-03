import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync, chmodSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

import {
  detectHermes,
  effectiveHermesRoot,
  executableCandidates,
  nativeHermesRoot,
  validProfileName,
} from "../src/detect.mjs";

const IS_WINDOWS = process.platform === "win32";

function tempHome() {
  return mkdtempSync(path.join(os.tmpdir(), "cortex-hermes-"));
}

/** @param {string} file */
function writeExecutable(file) {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, "#!/bin/sh\nexit 0\n");
  if (!IS_WINDOWS) chmodSync(file, 0o755);
}

/** Detect with the current platform's conventions against a temp home. */
function detectAt(homeDir, extra = {}) {
  return detectHermes({
    platform: "linux",
    homeDir,
    env: {},
    resolveOnPath: () => undefined,
    ...extra,
  });
}

test("profile name validation mirrors the desktop rules", () => {
  assert.equal(validProfileName("zeus"), true);
  assert.equal(validProfileName("agent-2_x"), true);
  assert.equal(validProfileName("9lives"), true);
  assert.equal(validProfileName("Invalid Name"), false);
  assert.equal(validProfileName("-leading"), false);
  assert.equal(validProfileName("UPPER"), false);
  assert.equal(validProfileName(""), false);
  assert.equal(validProfileName("a".repeat(65)), false);
  assert.equal(validProfileName("a".repeat(64)), true);
});

test("native roots per platform", () => {
  assert.equal(nativeHermesRoot({ platform: "linux", homeDir: "/home/p" }), path.join("/home/p", ".hermes"));
  assert.equal(
    nativeHermesRoot({ platform: "win32", homeDir: "C:\\Users\\p", localAppData: "C:\\Users\\p\\AppData\\Local" }),
    path.join("C:\\Users\\p\\AppData\\Local", "hermes"),
  );
  assert.equal(
    nativeHermesRoot({ platform: "win32", homeDir: "C:\\Users\\p" }),
    path.join("C:\\Users\\p", "AppData", "Local", "hermes"),
  );
});

test("windows executable candidates cover venv and .venv Scripts layouts", () => {
  const root = "C:\\Users\\p\\AppData\\Local\\hermes";
  assert.deepEqual(executableCandidates(root, undefined, "win32"), [
    path.join(root, "hermes-agent", "venv", "Scripts", "hermes-acp.exe"),
    path.join(root, "hermes-agent", ".venv", "Scripts", "hermes-acp.exe"),
  ]);
});

test("configured home inside the native root collapses to the native root", () => {
  const home = tempHome();
  const native = path.join(home, ".hermes");
  mkdirSync(path.join(native, "work"), { recursive: true });
  assert.equal(effectiveHermesRoot(native, path.join(native, "work")), native);
});

test("active profile home resolves to its grandparent root", () => {
  const root = path.join(tempHome(), "mounted-hermes");
  const active = path.join(root, "profiles", "active");
  mkdirSync(active, { recursive: true });
  assert.equal(effectiveHermesRoot(path.join(tempHome(), ".hermes"), active), root);
});

test("outside-native custom root stays custom", () => {
  const home = tempHome();
  const custom = path.join(home, "custom-root");
  mkdirSync(custom, { recursive: true });
  assert.equal(effectiveHermesRoot(path.join(home, ".hermes"), custom), custom);
});

test("discovers venv layout and sorted valid profiles, never following symlinks", { skip: IS_WINDOWS && "symlinks need elevation on Windows" }, () => {
  const home = tempHome();
  const executable = path.join(home, ".hermes", "hermes-agent", "venv", "bin", "hermes-acp");
  writeExecutable(executable);
  const profiles = path.join(home, ".hermes", "profiles");
  mkdirSync(path.join(profiles, "zeus"), { recursive: true });
  mkdirSync(path.join(profiles, "ctrader"), { recursive: true });
  mkdirSync(path.join(profiles, "Invalid Name"), { recursive: true });
  symlinkSync(path.join(profiles, "zeus"), path.join(profiles, "linked"), "dir");

  const found = detectAt(home);
  assert.equal(found.installed, true);
  assert.equal(found.executable, executable);
  assert.deepEqual(
    found.profiles.map((profile) => profile.name),
    ["ctrader", "zeus"],
  );
  assert.equal(found.profilesError, undefined);
});

test("discovers .venv layout", () => {
  const home = tempHome();
  const executable = path.join(home, ".hermes", "hermes-agent", ".venv", "bin", "hermes-acp");
  writeExecutable(executable);
  const found = detectAt(home);
  assert.equal(found.executable, executable);
});

test("PATH discovery wins over the canonical layout", () => {
  const home = tempHome();
  const pathExecutable = path.join(home, "path-bin", "hermes-acp");
  const canonical = path.join(home, ".hermes", "hermes-agent", "venv", "bin", "hermes-acp");
  writeExecutable(pathExecutable);
  writeExecutable(canonical);
  const found = detectAt(home, {
    resolveOnPath: (command) => (command === "hermes-acp" ? pathExecutable : undefined),
  });
  assert.equal(found.executable, pathExecutable);
});

test("HERMES_HOME custom root controls install and profile roots", () => {
  const home = tempHome();
  const custom = path.join(home, "mounted-hermes");
  const executable = path.join(custom, "hermes-agent", ".venv", "bin", "hermes-acp");
  writeExecutable(executable);
  mkdirSync(path.join(custom, "profiles", "ocean"), { recursive: true });
  const found = detectAt(home, { env: { HERMES_HOME: custom } });
  assert.equal(found.executable, executable);
  assert.deepEqual(found.profiles, [
    { name: "ocean", home: path.join(custom, "profiles", "ocean") },
  ]);
});

test("missing profiles directory is not an error", () => {
  const home = tempHome();
  const found = detectAt(home);
  assert.equal(found.installed, false);
  assert.deepEqual(found.profiles, []);
  assert.equal(found.profilesError, undefined);
});

test("profiles path that is a file reports an enumeration error", () => {
  const home = tempHome();
  mkdirSync(path.join(home, ".hermes"), { recursive: true });
  writeFileSync(path.join(home, ".hermes", "profiles"), "not a directory");
  const found = detectAt(home);
  assert.deepEqual(found.profiles, []);
  assert.match(found.profilesError ?? "", /Could not read Hermes profiles/);
});

test("windows discovery under LOCALAPPDATA", () => {
  const home = tempHome();
  const localAppData = path.join(home, "AppData", "Local");
  const executable = path.join(localAppData, "hermes", "hermes-agent", "venv", "Scripts", "hermes-acp.exe");
  writeExecutable(executable);
  mkdirSync(path.join(localAppData, "hermes", "profiles", "windows_agent"), { recursive: true });
  const found = detectHermes({
    platform: "win32",
    homeDir: home,
    env: { LOCALAPPDATA: localAppData },
    resolveOnPath: () => undefined,
  });
  assert.equal(found.executable, executable);
  assert.deepEqual(
    found.profiles.map((profile) => profile.name),
    ["windows_agent"],
  );
});
