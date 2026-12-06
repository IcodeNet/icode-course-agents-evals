// @ts-check
// An adapter for the Anthropic Messages API (POST {baseUrl}/v1/messages).
import { checkBaseUrl, checkKey, checkTimeout, parseArgs, postJson, ProviderConfigError, ProviderError, toCount } from "./http.mjs";

/**
 * @typedef {import("./openai-compatible.mjs").Message} Message
 * @typedef {import("./openai-compatible.mjs").ModelTurn} ModelTurn
 * @typedef {import("./openai-compatible.mjs").ToolDefinition} ToolDefinition
 * @typedef {import("./openai-compatible.mjs").FormatError} FormatError
 * @typedef {import("./openai-compatible.mjs").Provider} Provider
 */

export const ANTHROPIC_VERSION = "2023-06-01";

/**
 * @typedef {object} AnthropicOptions
 * @property {string} apiKey
 * @property {string} model
 * @property {number} [timeoutMs]     Defaults to 60000.
 * @property {string} [baseUrl]       Defaults to https://api.anthropic.com
 * @property {string} [id]            Defaults to "anthropic".
 * @property {number} [maxResponseBytes] Defaults to 5 MB.
 * @property {typeof fetch} [fetch]   For tests; defaults to the global fetch.
 */

/**
 * Maps the course's messages to Messages API messages. Tool results become tool_result blocks in a user message;
 * consecutive user-side messages merge into one, as the API expects every result of a turn together.
 * @param {readonly Message[]} messages
 */
export function toAnthropicMessages(messages) {
  /** @type {{ role: "user" | "assistant"; content: string | Record<string, unknown>[] }[]} */
  const out = [];
  /** @param {Record<string, unknown>} block */
  const pushUserBlock = (block) => {
    const last = out[out.length - 1];
    if (last?.role === "user") {
      if (typeof last.content === "string") last.content = [{ type: "text", text: last.content }];
      last.content.push(block);
    } else out.push({ role: "user", content: [block] });
  };
  for (const message of messages) {
    if (message.role === "user") {
      const last = out[out.length - 1];
      if (last?.role === "user") pushUserBlock({ type: "text", text: message.content });
      else out.push({ role: "user", content: message.content });
    } else if (message.role === "tool") {
      pushUserBlock({ type: "tool_result", tool_use_id: message.toolCallId, content: message.content });
    } else if (message.toolCalls?.length) {
      /** @type {Record<string, unknown>[]} */
      const blocks = message.content ? [{ type: "text", text: message.content }] : [];
      for (const call of message.toolCalls) blocks.push({ type: "tool_use", id: call.id, name: call.name, input: call.args ?? {} });
      out.push({ role: "assistant", content: blocks });
    } else out.push({ role: "assistant", content: message.content });
  }
  return out;
}

/** @param {readonly ToolDefinition[]} tools */
export function toAnthropicTools(tools) {
  return tools.map((tool) => ({ name: tool.name, description: tool.description, input_schema: tool.inputSchema }));
}

/**
 * Maps a Messages API response to a ModelTurn. Text blocks join with a newline; tool_use blocks become tool calls.
 * @param {any} json
 * @returns {{ turn: ModelTurn; formatErrors: FormatError[]; stopReason: string; usage: import("./http.mjs").Usage } | undefined}
 */
export function fromAnthropicResponse(json) {
  if (!Array.isArray(json?.content)) return undefined;
  /** @type {ModelTurn} */
  const turn = {};
  /** @type {FormatError[]} */
  const formatErrors = [];
  const texts = [];
  const calls = [];
  for (const [index, block] of json.content.entries()) {
    if (block?.type === "text" && typeof block.text === "string") texts.push(block.text);
    else if (block?.type === "tool_use") {
      const id = typeof block.id === "string" && block.id ? block.id : `toolu_${index + 1}`;
      const name = typeof block.name === "string" ? block.name : "";
      const parsed = parseArgs(block.input);
      if (!parsed.ok) formatErrors.push({ toolCallId: id, name, error: parsed.error });
      if (!name) formatErrors.push({ toolCallId: id, name, error: "tool call has no name" });
      calls.push({ id, name, args: parsed.ok ? parsed.args : {} });
    }
  }
  const text = texts.join("\n");
  if (text) turn.text = text;
  if (calls.length) turn.toolCalls = calls;
  return {
    turn,
    formatErrors,
    stopReason: typeof json.stop_reason === "string" ? json.stop_reason : "unknown",
    usage: { input: toCount(json?.usage?.input_tokens), output: toCount(json?.usage?.output_tokens) },
  };
}

/**
 * Creates an Anthropic provider. The key lives only in this closure, never on the returned object.
 * @param {AnthropicOptions} options
 * @returns {Provider}
 */
export function anthropic(options) {
  const id = options.id ?? "anthropic";
  if (!options.apiKey) throw new ProviderConfigError(`${id}: an API key is required`);
  if (!options.model) throw new ProviderConfigError(`${id}: a model name is required`);
  const baseUrl = checkBaseUrl(id, options.baseUrl ?? "https://api.anthropic.com");
  const apiKey = checkKey(id, options.apiKey);
  const timeoutMs = checkTimeout(id, options.timeoutMs ?? 60_000);
  const maxResponseBytes = options.maxResponseBytes ?? 5_000_000;
  const model = options.model;

  return {
    id,
    kind: "anthropic",
    model,
    baseUrl,
    paid: true,
    async complete(request) {
      /** @type {Record<string, unknown>} */
      const body = {
        model,
        max_tokens: request.maxTokens ?? 1024,
        messages: toAnthropicMessages(request.messages),
        temperature: request.temperature ?? 0,
      };
      if (request.system) body.system = request.system;
      if (request.tools?.length) body.tools = toAnthropicTools(request.tools);
      const { json, latencyMs } = await postJson({
        provider: id,
        url: `${baseUrl}/v1/messages`,
        headers: { "content-type": "application/json", "x-api-key": apiKey, "anthropic-version": ANTHROPIC_VERSION },
        body,
        timeoutMs,
        maxResponseBytes,
        secrets: [apiKey],
        fetchImpl: options.fetch,
      });
      const mapped = fromAnthropicResponse(json);
      if (!mapped) throw new ProviderError(id, "bad_response", "response has no content array");
      return { ...mapped, latencyMs };
    },
  };
}
