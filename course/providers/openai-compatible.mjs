// @ts-check
// An adapter for any server that speaks the OpenAI Chat Completions API (POST {baseUrl}/chat/completions):
// OpenAI itself, Ollama's /v1 endpoint, LM Studio, vLLM and OpenRouter.
import { checkBaseUrl, checkKey, checkTimeout, parseArgs, postJson, ProviderConfigError, ProviderError, toCount } from "./http.mjs";

/**
 * The course's own types, from Module 1 (steps 10 and 11).
 * @typedef {{ id: string; name: string; args: Record<string, unknown> }} ToolCall
 * @typedef {{ role: "user"; content: string } | { role: "assistant"; content: string; toolCalls?: ToolCall[] } | { role: "tool"; toolCallId: string; content: string }} Message
 * @typedef {{ text?: string; toolCalls?: ToolCall[] }} ModelTurn
 * @typedef {{ name: string; description: string; inputSchema: Record<string, unknown> | object }} ToolDefinition
 */

/**
 * What every adapter returns for one call.
 * @typedef {{ toolCallId: string; name: string; error: string }} FormatError
 * @typedef {object} Completion
 * @property {ModelTurn} turn                 The reply in the course's ModelTurn shape.
 * @property {import("./http.mjs").Usage} usage  Input and output tokens, as the provider reports them (0 when absent).
 * @property {number} latencyMs              Wall-clock time of the HTTP call.
 * @property {FormatError[]} formatErrors     Tool calls whose arguments were not a JSON object; their args are {}.
 * @property {string} stopReason             The provider's finish or stop reason, or "unknown".
 */

/**
 * @typedef {object} CompletionRequest
 * @property {readonly Message[]} messages
 * @property {string} [system]               Sent as the system prompt.
 * @property {readonly ToolDefinition[]} [tools]
 * @property {number} [temperature]          Defaults to 0.
 * @property {number} [maxTokens]            Sent only when set (Anthropic defaults it to 1024, as its API requires one).
 */

/**
 * @typedef {object} Provider
 * @property {string} id           Stable name, such as "ollama", "openai" or "anthropic".
 * @property {"openai-compatible" | "anthropic"} kind
 * @property {string} model
 * @property {string} baseUrl
 * @property {boolean} paid        True when calls are billed by the provider.
 * @property {(request: CompletionRequest) => Promise<Completion>} complete
 */

/**
 * @typedef {object} OpenAiCompatibleOptions
 * @property {string} baseUrl         e.g. https://api.openai.com/v1 or http://localhost:11434/v1
 * @property {string} [apiKey]        Sent as a Bearer token; omit for a local server such as Ollama.
 * @property {string} model
 * @property {number} [timeoutMs]     Defaults to 60000.
 * @property {string} [id]            Defaults to "openai-compatible".
 * @property {boolean} [paid]         Defaults to true when an API key is set.
 * @property {number} [maxResponseBytes] Defaults to 5 MB.
 * @property {typeof fetch} [fetch]   For tests; defaults to the global fetch.
 */

/**
 * Maps the course's messages to Chat Completions messages.
 * @param {readonly Message[]} messages
 * @param {string} [system]
 */
export function toOpenAiMessages(messages, system) {
  /** @type {Record<string, unknown>[]} */
  const out = system ? [{ role: "system", content: system }] : [];
  for (const message of messages) {
    if (message.role === "user") out.push({ role: "user", content: message.content });
    else if (message.role === "tool") out.push({ role: "tool", tool_call_id: message.toolCallId, content: message.content });
    else if (message.toolCalls?.length) {
      out.push({
        role: "assistant",
        content: message.content || null,
        tool_calls: message.toolCalls.map((call) => ({
          id: call.id,
          type: "function",
          function: { name: call.name, arguments: JSON.stringify(call.args ?? {}) },
        })),
      });
    } else out.push({ role: "assistant", content: message.content });
  }
  return out;
}

/** @param {readonly ToolDefinition[]} tools */
export function toOpenAiTools(tools) {
  return tools.map((tool) => ({
    type: "function",
    function: { name: tool.name, description: tool.description, parameters: tool.inputSchema },
  }));
}

/**
 * Maps a Chat Completions response to a ModelTurn. Malformed tool arguments become format errors, never throws.
 * @param {any} json
 * @returns {{ turn: ModelTurn; formatErrors: FormatError[]; stopReason: string; usage: import("./http.mjs").Usage } | undefined}
 */
export function fromOpenAiResponse(json) {
  const choice = Array.isArray(json?.choices) ? json.choices[0] : undefined;
  const message = choice?.message;
  if (!message || typeof message !== "object") return undefined;
  /** @type {ModelTurn} */
  const turn = {};
  if (typeof message.content === "string" && message.content !== "") turn.text = message.content;
  /** @type {FormatError[]} */
  const formatErrors = [];
  const rawCalls = Array.isArray(message.tool_calls) ? message.tool_calls : [];
  if (rawCalls.length) {
    turn.toolCalls = rawCalls.map((/** @type {any} */ raw, /** @type {number} */ index) => {
      const id = typeof raw?.id === "string" && raw.id ? raw.id : `call_${index + 1}`;
      const name = typeof raw?.function?.name === "string" ? raw.function.name : "";
      const parsed = parseArgs(raw?.function?.arguments);
      if (!parsed.ok) formatErrors.push({ toolCallId: id, name, error: parsed.error });
      if (!name) formatErrors.push({ toolCallId: id, name, error: "tool call has no name" });
      return { id, name, args: parsed.ok ? parsed.args : {} };
    });
  }
  return {
    turn,
    formatErrors,
    stopReason: typeof choice.finish_reason === "string" ? choice.finish_reason : "unknown",
    usage: { input: toCount(json?.usage?.prompt_tokens), output: toCount(json?.usage?.completion_tokens) },
  };
}

/**
 * Creates an OpenAI-compatible provider. The key lives only in this closure: it is not a property of the returned
 * object, so printing or serialising the provider cannot reveal it.
 * @param {OpenAiCompatibleOptions} options
 * @returns {Provider}
 */
export function openAiCompatible(options) {
  const id = options.id ?? "openai-compatible";
  if (!options.model) throw new ProviderConfigError(`${id}: a model name is required`);
  const baseUrl = checkBaseUrl(id, options.baseUrl);
  const apiKey = options.apiKey ? checkKey(id, options.apiKey) : undefined;
  const timeoutMs = checkTimeout(id, options.timeoutMs ?? 60_000);
  const maxResponseBytes = options.maxResponseBytes ?? 5_000_000;
  const model = options.model;

  return {
    id,
    kind: "openai-compatible",
    model,
    baseUrl,
    paid: options.paid ?? apiKey !== undefined,
    async complete(request) {
      /** @type {Record<string, unknown>} */
      const body = {
        model,
        messages: toOpenAiMessages(request.messages, request.system),
        temperature: request.temperature ?? 0,
      };
      if (request.tools?.length) body.tools = toOpenAiTools(request.tools);
      if (request.maxTokens !== undefined) body.max_tokens = request.maxTokens;
      /** @type {Record<string, string>} */
      const headers = { "content-type": "application/json" };
      if (apiKey) headers.authorization = `Bearer ${apiKey}`;
      const { json, latencyMs } = await postJson({
        provider: id,
        url: `${baseUrl}/chat/completions`,
        headers,
        body,
        timeoutMs,
        maxResponseBytes,
        secrets: [apiKey],
        fetchImpl: options.fetch,
      });
      const mapped = fromOpenAiResponse(json);
      if (!mapped) throw new ProviderError(id, "bad_response", "response has no choices[0].message");
      return { ...mapped, latencyMs };
    },
  };
}
