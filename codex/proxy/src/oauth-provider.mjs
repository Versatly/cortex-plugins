/**
 * OAuthClientProvider implementation (see `@modelcontextprotocol/sdk`
 * `client/auth.js`) backed by the owner-only TokenStore. The SDK drives
 * RFC 9728 discovery, dynamic client registration, PKCE, and token exchange;
 * this class only persists state and hands the authorization URL to the
 * caller-provided redirect handler.
 */
import { randomBytes } from "node:crypto";

const CLIENT_INFO = "client-info.json";
const TOKENS = "tokens.json";
const CODE_VERIFIER = "code-verifier.txt";
const STATE = "state.txt";

export class CortexOAuthProvider {
  /**
   * @param {{
   *   store: import("./token-store.mjs").TokenStore,
   *   callbackUrl: string,
   *   clientName?: string,
   *   onRedirect: (authorizationUrl: URL) => void | Promise<void>,
   * }} options
   */
  constructor({ store, callbackUrl, clientName = "Cortex Codex proxy", onRedirect }) {
    this.store = store;
    this.callbackUrl = callbackUrl;
    this.clientName = clientName;
    this.onRedirect = onRedirect;
  }

  get redirectUrl() {
    return this.callbackUrl;
  }

  get clientMetadata() {
    return {
      client_name: this.clientName,
      redirect_uris: [this.callbackUrl],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    };
  }

  /** Random per-authorization state, persisted so the callback can verify it. */
  async state() {
    const state = randomBytes(24).toString("base64url");
    await this.store.writeText(STATE, state);
    return state;
  }

  /** @returns {Promise<string | undefined>} */
  async expectedState() {
    return this.store.readText(STATE);
  }

  async clientInformation() {
    return this.store.readJson(CLIENT_INFO);
  }

  /** @param {unknown} info */
  async saveClientInformation(info) {
    await this.store.writeJson(CLIENT_INFO, info);
  }

  async tokens() {
    return this.store.readJson(TOKENS);
  }

  /** @param {unknown} tokens */
  async saveTokens(tokens) {
    await this.store.writeJson(TOKENS, tokens);
  }

  /** @param {URL} authorizationUrl */
  async redirectToAuthorization(authorizationUrl) {
    await this.onRedirect(authorizationUrl);
  }

  /** @param {string} verifier */
  async saveCodeVerifier(verifier) {
    await this.store.writeText(CODE_VERIFIER, verifier);
  }

  async codeVerifier() {
    const verifier = await this.store.readText(CODE_VERIFIER);
    if (verifier === undefined) {
      throw new Error("no PKCE code verifier is stored; restart the authorization flow");
    }
    return verifier;
  }

  /** @param {"all" | "client" | "tokens" | "verifier"} scope */
  async invalidateCredentials(scope) {
    switch (scope) {
      case "all":
        await this.store.clear();
        break;
      case "client":
        await this.store.remove(CLIENT_INFO);
        break;
      case "tokens":
        await this.store.remove(TOKENS);
        break;
      case "verifier":
        await this.store.remove(CODE_VERIFIER);
        break;
      default:
        throw new Error(`unknown credential scope: ${scope}`);
    }
  }
}
