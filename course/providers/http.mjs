// @ts-check
// Shared HTTP plumbing for the provider adapters: base URL checks, one JSON POST with a timeout and a size limit,
// and errors that never carry an API key or a response body.

/** @typedef {{ input: number; output: number }} Usage */

/**
 * @typedef {"config" | "auth" | "rate_limit" | "server" | "http" | "timeout" | "network" | "too_large" | "bad_response"} ProviderErrorKind
 */

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** Thrown for a provider that cannot be configured, before any request is made. */
export class ProviderConfigError extends Error {
  /** @param {string} message */
  constructor(message) {
    super(message);
    this.name = "ProviderConfigError";
    /** @type {ProviderErrorKind} */
    this.kind = "config";
  }
}

/** Thrown for a failed call. The message names the provider, the kind and the HTTP status; never a body or a key. */
export class ProviderError extends Error {
  /**
   * @param {string} provider
   * @param {ProviderErrorKind} kind
   * @param {string} message
   * @param {{ status?: number; retryAfter?: string }} [extra]
   */
  constructor(provider, kind, message, extra = {}) {
    super(`${provider}: ${message}`);
    this.name = "ProviderError";
    this.provider = provider;
    this.kind = kind;
    this.status = extra.status;
    this.retryAfter = extra.retryAfter;
  }
}

/**
 * Checks and normalises a base URL. HTTPS is required, except for http on localhost, 127.0.0.1 and [::1]. A URL with
 * a user name, password, query or fragment is refused, so a key cannot hide in it. Returns the URL without a
 * trailing slash.
 * @param {string} provider
 * @param {string} baseUrl
 */
export function checkBaseUrl(provider, baseUrl) {
  /** @type {URL} */
  let url;
  try {
    url = new URL(baseUrl);
  } catch {
    throw new ProviderConfigError(`${provider}: base URL is not a valid URL`);
  }
  if (url.username || url.password) throw new ProviderConfigError(`${provider}: base URL must not contain credentials`);
  if (url.search || url.hash || /[?#]/.test(baseUrl)) throw new ProviderConfigError(`${provider}: base URL must not contain a query or fragment`);
  if (url.protocol === "http:") {
    if (!LOCAL_HOSTS.has(url.hostname)) {
      throw new ProviderConfigError(`${provider}: base URL must use https (http is allowed only for localhost and 127.0.0.1)`);
    }
  } else if (url.protocol !== "https:") {
    throw new ProviderConfigError(`${provider}: base URL must use https`);
  }
  return url.toString().replace(/\/+$/, "");
}

/**
 * Replaces every occurrence of each secret in the text with [REDACTED]. Used on every message an adapter throws, as
 * a second line of defence behind never putting the key there in the first place.
 * @param {string} text
 * @param {readonly (string | undefined)[]} secrets
 */
export function redact(text, secrets) {
  let out = text;
  for (const secret of secrets) if (secret && secret.length >= 4) out = out.split(secret).join("[REDACTED]");
  return out;
}

/**
 * Returns a copy of the headers with Authorization, x-api-key and any other key-like header replaced, for printing.
 * @param {Record<string, string>} headers
 */
export function redactHeaders(headers) {
  /** @type {Record<string, string>} */
  const out = {};
  for (const [name, value] of Object.entries(headers)) {
    out[name] = /^(authorization|x-api-key|api-key|proxy-authorization)$/i.test(name) ? "[REDACTED]" : value;
  }
  return out;
}

/**
 * Reads a response body as text, stopping with an error once it passes `maxBytes`.
 * @param {Response} response
 * @param {number} maxBytes
 * @returns {Promise<string | undefined>} undefined when the body is too large
 */
async function readLimited(response, maxBytes) {
  const declared = Number(response.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) {
    await response.body?.cancel().catch(() => {});
    return undefined;
  }
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      return undefined;
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

/**
 * @typedef {object} PostOptions
 * @property {string} provider     Provider id, used in error messages.
 * @property {string} url          Full endpoint URL, already built from a checked base URL.
 * @property {Record<string, string>} headers
 * @property {unknown} body        Sent as JSON.
 * @property {number} timeoutMs    Covers the whole call, body included.
 * @property {number} maxResponseBytes
 * @property {readonly (string | undefined)[]} secrets  Values that must never appear in an error message.
 * @property {typeof fetch} [fetchImpl]
 */

/**
 * POSTs JSON and returns the parsed JSON reply with the call's latency. Fails with a ProviderError for a timeout,
 * a network failure, a non-2xx status (401/403 auth, 429 rate limit, 5xx server), a body over the limit or a body
 * that is not JSON. Redirects are refused, so the key is only ever sent to the configured host.
 * @param {PostOptions} options
 * @returns {Promise<{ json: any; latencyMs: number }>}
 */
export async function postJson(options) {
  const { provider, url, headers, body, timeoutMs, maxResponseBytes, secrets } = options;
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const fail = (/** @type {ProviderErrorKind} */ kind, /** @type {string} */ message, extra = {}) =>
    new ProviderError(provider, kind, redact(message, secrets), extra);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const started = performance.now();
  try {
    /** @type {Response} */
    let response;
    try {
      response = await fetchImpl(url, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        signal: controller.signal,
        redirect: "error",
      });
    } catch (error) {
      if (controller.signal.aborted) throw fail("timeout", `request timed out after ${timeoutMs} ms`);
      const code = /** @type {any} */ (error)?.cause?.code;
      throw fail("network", `network error${typeof code === "string" && /^[A-Z_]+$/.test(code) ? ` (${code})` : ""}; check the base URL and that the server is running`);
    }

    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      const status = response.status;
      if (status === 401 || status === 403)
        throw fail("auth", `authentication failed (HTTP ${status}); check the API key for this provider`, { status });
      if (status === 429) {
        const retry = response.headers.get("retry-after") ?? undefined;
        // Only a number of seconds or an HTTP date is passed on; anything else in the header is dropped.
        const retryAfter = retry && (/^\d{1,6}$/.test(retry) || /^[A-Z][a-z]{2}, \d{2} [A-Z][a-z]{2} \d{4} \d{2}:\d{2}:\d{2} GMT$/.test(retry)) ? retry : undefined;
        throw fail("rate_limit", `rate limited (HTTP 429)${retryAfter ? `; retry after ${retryAfter}` : ""}`, { status, retryAfter });
      }
      if (status >= 500) throw fail("server", `provider server error (HTTP ${status}); try again later`, { status });
      throw fail("http", `request rejected (HTTP ${status}); check the model name and request settings`, { status });
    }

    /** @type {string | undefined} */
    let text;
    try {
      text = await readLimited(response, maxResponseBytes);
    } catch {
      if (controller.signal.aborted) throw fail("timeout", `request timed out after ${timeoutMs} ms`);
      throw fail("network", "network error while reading the response");
    }
    if (text === undefined) throw fail("too_large", `response larger than ${maxResponseBytes} bytes`);
    try {
      return { json: JSON.parse(text), latencyMs: Math.round(performance.now() - started) };
    } catch {
      throw fail("bad_response", "response is not valid JSON");
    }
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Parses a tool call's JSON argument string. Never throws: malformed JSON, or JSON that is not an object, comes back
 * as an error the caller records as a format error.
 * @param {unknown} raw
 * @returns {{ ok: true; args: Record<string, unknown> } | { ok: false; error: string }}
 */
export function parseArgs(raw) {
  if (raw === undefined || raw === null || raw === "") return { ok: true, args: {} };
  if (typeof raw === "object") {
    return Array.isArray(raw) ? { ok: false, error: "arguments must be a JSON object" } : { ok: true, args: /** @type {Record<string, unknown>} */ (raw) };
  }
  if (typeof raw !== "string") return { ok: false, error: "arguments must be a JSON object" };
  try {
    const value = JSON.parse(raw);
    if (typeof value !== "object" || value === null || Array.isArray(value)) return { ok: false, error: "arguments must be a JSON object" };
    return { ok: true, args: value };
  } catch {
    return { ok: false, error: "arguments are not valid JSON" };
  }
}

/** @param {unknown} value */
export const toCount = (value) => (typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : 0);

/** The longest timeout setTimeout accepts; a larger value would fire at once. */
export const MAX_TIMEOUT_MS = 2_147_483_647;

/**
 * A timeout in milliseconds: a positive whole number no larger than MAX_TIMEOUT_MS.
 * @param {string} provider @param {unknown} value @returns {number}
 */
export function checkTimeout(provider, value) {
  if (typeof value !== "number" || !Number.isInteger(value) || value <= 0 || value > MAX_TIMEOUT_MS) {
    throw new ProviderConfigError(`${provider}: timeout must be a whole number of milliseconds from 1 to ${MAX_TIMEOUT_MS}`);
  }
  return value;
}

/**
 * An API key that can be sent in a header: printable ASCII with no spaces. The key itself is never put in the message.
 * @param {string} provider @param {string} key @returns {string}
 */
export function checkKey(provider, key) {
  if (!/^[\x21-\x7e]+$/.test(key)) throw new ProviderConfigError(`${provider}: API key contains characters that cannot be sent in a header`);
  return key;
}
