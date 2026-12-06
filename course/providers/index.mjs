// @ts-check
// Provider adapters for running the course's agent and judge against real models. The graded course never uses
// them: every step's tests run on scripted fakes, offline and free. These adapters back the course's own interfaces
// (Model.next(messages) → ModelTurn, and Judge = (prompt) => Promise<string>) with a real model, and report each
// call's token usage and latency on the side, so the interfaces themselves stay unchanged.
import { anthropic } from "./anthropic.mjs";
import { MAX_TIMEOUT_MS, ProviderConfigError } from "./http.mjs";
import { openAiCompatible } from "./openai-compatible.mjs";

export { anthropic, ANTHROPIC_VERSION, fromAnthropicResponse, toAnthropicMessages, toAnthropicTools } from "./anthropic.mjs";
export { checkBaseUrl, ProviderConfigError, ProviderError, redact, redactHeaders } from "./http.mjs";
export { fromOpenAiResponse, openAiCompatible, toOpenAiMessages, toOpenAiTools } from "./openai-compatible.mjs";

/**
 * @typedef {import("./openai-compatible.mjs").Provider} Provider
 * @typedef {import("./openai-compatible.mjs").Message} Message
 * @typedef {import("./openai-compatible.mjs").ModelTurn} ModelTurn
 * @typedef {import("./openai-compatible.mjs").ToolDefinition} ToolDefinition
 * @typedef {import("./openai-compatible.mjs").FormatError} FormatError
 */

/**
 * What a runner can read about each call: the same usage shape as a Module 5 trace generation ({ input, output }).
 * @typedef {object} CallRecord
 * @property {string} provider
 * @property {string} model
 * @property {import("./http.mjs").Usage} usage
 * @property {number} latencyMs
 * @property {FormatError[]} formatErrors
 * @property {string} stopReason
 */

/**
 * @typedef {object} ModelOptions
 * @property {string} [system]
 * @property {readonly ToolDefinition[]} [tools]  Step 11's ToolDefinition (name, description, inputSchema).
 * @property {number} [temperature]               Defaults to 0.
 * @property {number} [maxTokens]
 * @property {(record: CallRecord) => void} [onCall]
 */

/** @param {Provider} provider @param {import("./openai-compatible.mjs").Completion} completion @returns {CallRecord} */
function recordOf(provider, completion) {
  return {
    provider: provider.id,
    model: provider.model,
    usage: completion.usage,
    latencyMs: completion.latencyMs,
    formatErrors: completion.formatErrors,
    stopReason: completion.stopReason,
  };
}

/**
 * Wraps a provider as the course's Model. `last` holds the latest call's record and `calls` every record, so a
 * runner reads usage, latency and format errors without changing Model.next.
 * @param {Provider} provider
 * @param {ModelOptions} [options]
 * @returns {{ next(messages: readonly Message[]): Promise<ModelTurn>; last: CallRecord | undefined; calls: CallRecord[] }}
 */
export function asModel(provider, options = {}) {
  /** @type {CallRecord[]} */
  const calls = [];
  const model = {
    /** @type {CallRecord | undefined} */
    last: undefined,
    calls,
    /** @param {readonly Message[]} messages */
    async next(messages) {
      const completion = await provider.complete({
        messages,
        system: options.system,
        tools: options.tools,
        temperature: options.temperature ?? 0,
        maxTokens: options.maxTokens,
      });
      const record = recordOf(provider, completion);
      model.last = record;
      calls.push(record);
      options.onCall?.(record);
      return completion.turn;
    },
  };
  return model;
}

/**
 * Wraps a provider as the course's Judge (step 40): one user message, no tools, temperature 0. The reply's text is
 * returned as is, for the course's own strict parser to check. `last` and `calls` work as in asModel.
 * @param {Provider} provider
 * @param {{ maxTokens?: number; onCall?: (record: CallRecord) => void }} [options]
 * @returns {((prompt: string) => Promise<string>) & { last: CallRecord | undefined; calls: CallRecord[] }}
 */
export function asJudge(provider, options = {}) {
  /** @type {CallRecord[]} */
  const calls = [];
  const judge = Object.assign(
    /** @param {string} prompt */
    async (prompt) => {
      const completion = await provider.complete({
        messages: [{ role: "user", content: prompt }],
        temperature: 0,
        maxTokens: options.maxTokens,
      });
      const record = recordOf(provider, completion);
      judge.last = record;
      calls.push(record);
      options.onCall?.(record);
      return completion.turn.text ?? "";
    },
    { last: /** @type {CallRecord | undefined} */ (undefined), calls },
  );
  return judge;
}

/** Default models. Each is a placeholder for a small, cheap model and is overridden by its *_MODEL variable. */
export const DEFAULT_MODELS = {
  openai: "gpt-4.1-mini",
  anthropic: "claude-haiku-4-5",
  ollama: "qwen2.5:1.5b",
};

/** @param {Record<string, string | undefined>} env @param {string} name */
const read = (env, name) => {
  const value = env[name]?.trim();
  return value ? value : undefined;
};

/**
 * Builds the configured providers, in the order ollama, openai, anthropic, with the stable ids "ollama", "openai"
 * and "anthropic". A provider whose key or endpoint is not set is skipped and reported to `onSkip`. A provider that
 * is set but invalid (an http URL for a remote host, a bad timeout) throws a ProviderConfigError. This function only
 * builds providers: it makes no request, and choosing which ones to run is the caller's decision.
 *
 * Variables: OLLAMA_BASE_URL (+ OLLAMA_MODEL), OPENAI_API_KEY (+ OPENAI_MODEL, OPENAI_BASE_URL),
 * ANTHROPIC_API_KEY (+ ANTHROPIC_MODEL, ANTHROPIC_BASE_URL), and PROVIDER_TIMEOUT_MS for all of them.
 * @param {Record<string, string | undefined>} env
 * @param {{ onSkip?: (id: string, reason: string) => void; fetch?: typeof fetch }} [options]
 * @returns {Provider[]}
 */
export function providersFromEnv(env, options = {}) {
  /** @type {Provider[]} */
  const providers = [];
  const skip = options.onSkip ?? (() => {});
  const timeoutText = read(env, "PROVIDER_TIMEOUT_MS");
  const timeoutMs = timeoutText === undefined ? 60_000 : Number(timeoutText);
  if (!Number.isInteger(timeoutMs) || timeoutMs <= 0 || timeoutMs > MAX_TIMEOUT_MS) {
    throw new ProviderConfigError(`PROVIDER_TIMEOUT_MS must be a whole number of milliseconds from 1 to ${MAX_TIMEOUT_MS}`);
  }

  const ollamaUrl = read(env, "OLLAMA_BASE_URL");
  if (ollamaUrl) {
    // Ollama's server root (http://localhost:11434) serves the OpenAI-compatible API under /v1.
    const baseUrl = /^https?:\/\/[^/]+\/?$/i.test(ollamaUrl) ? `${ollamaUrl.replace(/\/$/, "")}/v1` : ollamaUrl;
    providers.push(
      openAiCompatible({ id: "ollama", baseUrl, model: read(env, "OLLAMA_MODEL") ?? DEFAULT_MODELS.ollama, timeoutMs, paid: false, fetch: options.fetch }),
    );
  } else skip("ollama", "OLLAMA_BASE_URL is not set");

  const openAiKey = read(env, "OPENAI_API_KEY");
  if (openAiKey) {
    providers.push(
      openAiCompatible({
        id: "openai",
        baseUrl: read(env, "OPENAI_BASE_URL") ?? "https://api.openai.com/v1",
        apiKey: openAiKey,
        model: read(env, "OPENAI_MODEL") ?? DEFAULT_MODELS.openai,
        timeoutMs,
        paid: true,
        fetch: options.fetch,
      }),
    );
  } else skip("openai", "OPENAI_API_KEY is not set");

  const anthropicKey = read(env, "ANTHROPIC_API_KEY");
  if (anthropicKey) {
    providers.push(
      anthropic({
        apiKey: anthropicKey,
        model: read(env, "ANTHROPIC_MODEL") ?? DEFAULT_MODELS.anthropic,
        baseUrl: read(env, "ANTHROPIC_BASE_URL"),
        timeoutMs,
        fetch: options.fetch,
      }),
    );
  } else skip("anthropic", "ANTHROPIC_API_KEY is not set");

  return providers;
}
