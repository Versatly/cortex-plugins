/**
 * Owner-only on-disk storage for OAuth client registration, tokens, and PKCE
 * state, keyed per server URL so multiple servers never collide.
 */
import { createHash } from "node:crypto";
import { chmod, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

export class TokenStore {
  /**
   * @param {{ baseDir: string, serverUrl: string }} options
   */
  constructor({ baseDir, serverUrl }) {
    const key = createHash("sha256").update(serverUrl).digest("hex").slice(0, 16);
    this.dir = path.join(baseDir, key);
  }

  /** @param {string} name @returns {string} */
  pathFor(name) {
    if (!/^[a-z0-9._-]+$/i.test(name)) throw new Error(`invalid store entry name: ${name}`);
    return path.join(this.dir, name);
  }

  async ensureDir() {
    await mkdir(this.dir, { recursive: true, mode: 0o700 });
    if (process.platform !== "win32") {
      await chmod(this.dir, 0o700);
    }
  }

  /**
   * @param {string} name
   * @returns {Promise<string | undefined>}
   */
  async readText(name) {
    try {
      return await readFile(this.pathFor(name), "utf8");
    } catch (error) {
      if (/** @type {NodeJS.ErrnoException} */ (error).code === "ENOENT") return undefined;
      throw error;
    }
  }

  /**
   * @param {string} name
   * @param {string} text
   */
  async writeText(name, text) {
    await this.ensureDir();
    const file = this.pathFor(name);
    await writeFile(file, text, { encoding: "utf8", mode: 0o600 });
    if (process.platform !== "win32") {
      await chmod(file, 0o600);
    }
  }

  /**
   * @param {string} name
   * @returns {Promise<any | undefined>}
   */
  async readJson(name) {
    const text = await this.readText(name);
    if (text === undefined) return undefined;
    try {
      return JSON.parse(text);
    } catch {
      throw new Error(`stored ${name} is corrupt; delete ${this.pathFor(name)} and retry`);
    }
  }

  /**
   * @param {string} name
   * @param {unknown} value
   */
  async writeJson(name, value) {
    await this.writeText(name, `${JSON.stringify(value, null, 2)}\n`);
  }

  /** @param {string} name */
  async remove(name) {
    await rm(this.pathFor(name), { force: true });
  }

  /** Remove every stored credential for this server. */
  async clear() {
    await rm(this.dir, { recursive: true, force: true });
  }
}
