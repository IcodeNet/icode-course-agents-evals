// Offline tests for the provider adapters. Global fetch is replaced in every test, so no request leaves the machine.
import { readFileSync } from "node:fs";
import { inspect } from "node:util";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { harbourTools, runAgent } from "../exercises/10/solution/index.ts";
import {
  anthropic,
  asJudge,
  asModel,
  checkBaseUrl,
  openAiCompatible,
  ProviderConfigError,
  ProviderError,
  providersFromEnv,
  redactHeaders,
} from "./index.mjs";

const fixturesUrl = new URL("./fixtures/", import.meta.url);
const openAiFixtures = JSON.parse(readFileSync(new URL("openai.json", fixturesUrl), "utf8"));
const anthropicFixtures = JSON.parse(readFileSync(new URL("anthropic.json", fixturesUrl), "utf8"));

const OPENAI_KEY = "sk-test-openai-NOT-A-REAL-KEY-7f3a9c";
const ANTHROPIC_KEY = "sk-ant-test-NOT-A-REAL-KEY-2b8e1d";

const lookupAccount = {
  name: "lookup_account",
  description: "Look up a customer's plan, seat count and account status by customer name.",
  inputSchema: {
    type: "object",
    properties: { customer: { type: "string", description: "Exact customer name", minLength: 1 } },
    required: ["customer"],
    additionalProperties: false,
  },
};

/** @type {{ url: string; init: RequestInit }[]} */
let requests;

/** Installs a fake global fetch that answers each request with the next reply in the list. */
function serve(...replies) {
  const queue = [...replies];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url, init) => {
      requests.push({ url: String(url), init });
      const next = queue.shift();
      if (!next) throw new Error("unexpected extra request");
      if (typeof next === "function") return next(init);
      return new Response(JSON.stringify(next.body), {
        status: next.status,
        headers: { "content-type": "application/json", ...(next.headers ?? {}) },
      });
    }),
  );
}

const sentBody = (index = 0) => JSON.parse(String(requests[index].init.body));
const sentHeaders = (index = 0) => /** @type {Record<string, string>} */ (requests[index].init.headers);

const openai = (extra = {}) => openAiCompatible({ id: "openai", baseUrl: "https://api.openai.test/v1", apiKey: OPENAI_KEY, model: "test-model", timeoutMs: 1000, ...extra });
const claude = (extra = {}) => anthropic({ apiKey: ANTHROPIC_KEY, model: "test-model", timeoutMs: 1000, baseUrl: "https://api.anthropic.test", ...extra });

beforeEach(() => {
  requests = [];
  // Any test that forgets to install a fake fails instead of reaching the network.
  vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("real network is not allowed in tests"); }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("openAiCompatible", () => {
  test("plain text answer: sends system, user and tools; returns text, usage and latency", async () => {
    const fx = openAiFixtures.text;
    serve(fx.response);
    const result = await openai().complete({
      system: "You triage Harbour Analytics support tickets.",
      messages: [{ role: "user", content: "Where do I download last month's invoice?" }],
      tools: [lookupAccount],
    });
    expect(requests[0].url).toBe(`https://api.openai.test/v1${fx.request.path}`);
    expect(sentBody()).toEqual(fx.request.body);
    expect(sentHeaders()).toEqual({ "content-type": "application/json", authorization: `Bearer ${OPENAI_KEY}` });
    expect(requests[0].init.redirect).toBe("error");
    expect(result.turn).toEqual({ text: "Invoices are under Settings > Billing. Route to billing." });
    expect(result.usage).toEqual({ input: 120, output: 14 });
    expect(result.stopReason).toBe("stop");
    expect(result.formatErrors).toEqual([]);
    expect(result.latencyMs).toBeGreaterThanOrEqual(0);
  });

  test("one tool call: parses the JSON arguments into args", async () => {
    const fx = openAiFixtures.toolCall;
    serve(fx.response);
    const result = await openai().complete({ messages: [{ role: "user", content: "Quayside Books cannot log in." }] });
    expect(sentBody()).toEqual(fx.request.body);
    expect(result.turn).toEqual({ toolCalls: [{ id: "call_a1", name: "lookup_account", args: { customer: "Quayside Books" } }] });
  });

  test("multiple tool calls: keeps their order and the accompanying text", async () => {
    serve(openAiFixtures.multipleToolCalls.response);
    const result = await openai().complete({ messages: [{ role: "user", content: "Compare Tidewater Foods and Quayside Books." }] });
    expect(result.turn).toEqual({
      text: "Checking both accounts.",
      toolCalls: [
        { id: "call_b1", name: "lookup_account", args: { customer: "Tidewater Foods" } },
        { id: "call_b2", name: "lookup_account", args: { customer: "Quayside Books" } },
      ],
    });
  });

  test("tool result round trip: the course's agent loop drives the adapter through a tool call to an answer", async () => {
    serve(openAiFixtures.toolCall.response, openAiFixtures.toolResultRoundTrip.response);
    const model = asModel(openai());
    const result = await runAgent(model, harbourTools, "Quayside Books cannot log in.");
    expect(result).toMatchObject({ answer: "Quayside Books is past due: route to billing.", stopReason: "answer", turns: 2 });
    expect(sentBody(1)).toEqual(openAiFixtures.toolResultRoundTrip.request.body);
    expect(model.calls.map((c) => c.usage)).toEqual([{ input: 90, output: 20 }, { input: 140, output: 12 }]);
    expect(model.last).toMatchObject({ provider: "openai", model: "test-model", stopReason: "stop" });
  });

  test("malformed tool arguments: no throw, args {} and one format error per bad call", async () => {
    serve(openAiFixtures.malformedArguments.response);
    const onCall = vi.fn();
    const model = asModel(openai(), { onCall });
    const turn = await model.next([{ role: "user", content: "Route this ticket." }]);
    expect(turn.toolCalls).toEqual([
      { id: "call_c1", name: "route_ticket", args: {} },
      { id: "call_c2", name: "route_ticket", args: {} },
      { id: "call_c3", name: "lookup_account", args: { customer: "Tidewater Foods" } },
    ]);
    expect(model.last?.formatErrors).toEqual([
      { toolCallId: "call_c1", name: "route_ticket", error: "arguments are not valid JSON" },
      { toolCallId: "call_c2", name: "route_ticket", error: "arguments must be a JSON object" },
    ]);
    expect(onCall).toHaveBeenCalledWith(model.last);
  });

  test("a local server gets no Authorization header and is not marked paid", async () => {
    serve(openAiFixtures.text.response);
    const local = openAiCompatible({ id: "ollama", baseUrl: "http://localhost:11434/v1", model: "test-model" });
    await local.complete({ messages: [{ role: "user", content: "hi" }] });
    expect(sentHeaders()).toEqual({ "content-type": "application/json" });
    expect(local.paid).toBe(false);
    expect(requests[0].url).toBe("http://localhost:11434/v1/chat/completions");
  });

  test("sends max_tokens only when asked", async () => {
    serve(openAiFixtures.text.response);
    await openai().complete({ messages: [{ role: "user", content: "hi" }], maxTokens: 50 });
    expect(sentBody().max_tokens).toBe(50);
  });
});

describe("anthropic", () => {
  test("plain text answer: top-level system, tools as input_schema, required headers", async () => {
    const fx = anthropicFixtures.text;
    serve(fx.response);
    const result = await claude().complete({
      system: "You triage Harbour Analytics support tickets.",
      messages: [{ role: "user", content: "Where do I download last month's invoice?" }],
      tools: [lookupAccount],
    });
    expect(requests[0].url).toBe(`https://api.anthropic.test${fx.request.path}`);
    expect(sentBody()).toEqual(fx.request.body);
    expect(sentHeaders()).toEqual({ "content-type": "application/json", "x-api-key": ANTHROPIC_KEY, "anthropic-version": "2023-06-01" });
    expect(requests[0].init.redirect).toBe("error");
    expect(result.turn).toEqual({ text: "Invoices are under Settings > Billing. Route to billing." });
    expect(result.usage).toEqual({ input: 130, output: 15 });
    expect(result.stopReason).toBe("end_turn");
  });

  test("one tool call: tool_use becomes a ToolCall", async () => {
    const fx = anthropicFixtures.toolCall;
    serve(fx.response);
    const result = await claude().complete({ messages: [{ role: "user", content: "Quayside Books cannot log in." }] });
    expect(sentBody()).toEqual(fx.request.body);
    expect(result.turn).toEqual({ toolCalls: [{ id: "toolu_a1", name: "lookup_account", args: { customer: "Quayside Books" } }] });
  });

  test("multiple tool calls and a tool result round trip: results go back together in one user message", async () => {
    serve(anthropicFixtures.multipleToolCalls.response, anthropicFixtures.toolResultRoundTrip.response);
    const model = asModel(claude());
    const result = await runAgent(model, harbourTools, "Compare Tidewater Foods and Quayside Books.");
    expect(model.calls).toHaveLength(2);
    expect(sentBody(0)).toEqual(anthropicFixtures.multipleToolCalls.request.body);
    expect(sentBody(1)).toEqual(anthropicFixtures.toolResultRoundTrip.request.body);
    expect(result.messages[1]).toEqual({
      role: "assistant",
      content: "Checking both accounts.",
      toolCalls: [
        { id: "toolu_b1", name: "lookup_account", args: { customer: "Tidewater Foods" } },
        { id: "toolu_b2", name: "lookup_account", args: { customer: "Quayside Books" } },
      ],
    });
    expect(result.answer).toBe("Tidewater Foods is active; Quayside Books is past due.");
    expect(model.last).toMatchObject({ provider: "anthropic", usage: { input: 180, output: 16 } });
  });

  test("malformed tool input: no throw, args {} and format errors", async () => {
    serve(anthropicFixtures.malformedArguments.response);
    const result = await claude().complete({ messages: [{ role: "user", content: "Route this ticket." }] });
    expect(result.turn.toolCalls?.map((c) => c.args)).toEqual([{}, {}, { customer: "Tidewater Foods" }]);
    expect(result.formatErrors.map((e) => e.toolCallId)).toEqual(["toolu_c1", "toolu_c2"]);
  });

  test("an API key is required", () => {
    expect(() => anthropic({ apiKey: "", model: "m" })).toThrow(ProviderConfigError);
  });
});

describe("asJudge", () => {
  test.each([
    ["openai", () => openai(), openAiFixtures.text.response],
    ["anthropic", () => claude(), anthropicFixtures.text.response],
  ])("%s: one user message, no tools, temperature 0; returns the text and records usage", async (_name, make, reply) => {
    serve(reply);
    const judge = asJudge(make());
    const text = await judge("Grade this reply.");
    expect(text).toBe("Invoices are under Settings > Billing. Route to billing.");
    const body = sentBody();
    expect(body.messages).toEqual([{ role: "user", content: "Grade this reply." }]);
    expect(body.tools).toBeUndefined();
    expect(body.system).toBeUndefined();
    expect(body.temperature).toBe(0);
    expect(judge.last?.usage.input).toBeGreaterThan(0);
  });
});

describe("errors", () => {
  test.each([
    [401, "auth"],
    [403, "auth"],
    [429, "rate_limit"],
    [500, "server"],
    [503, "server"],
    [400, "http"],
  ])("HTTP %i is a %s error without the response body", async (status, kind) => {
    serve({ status, body: { error: { message: `echo of the key ${OPENAI_KEY} and secret details` } }, headers: { "retry-after": "7" } });
    const error = await openai().complete({ messages: [{ role: "user", content: "hi" }] }).catch((e) => e);
    expect(error).toBeInstanceOf(ProviderError);
    expect(error.kind).toBe(kind);
    expect(error.status).toBe(status);
    expect(error.message).toContain(`HTTP ${status}`);
    expect(error.message).not.toContain("secret details");
    if (status === 429) expect(error.retryAfter).toBe("7");
  });

  test("401 from Anthropic names the provider and the fix", async () => {
    serve({ status: 401, body: { type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } } });
    await expect(claude().complete({ messages: [{ role: "user", content: "hi" }] })).rejects.toThrow(
      "anthropic: authentication failed (HTTP 401); check the API key for this provider",
    );
  });

  test("a request that outlives timeoutMs is aborted with a timeout error", async () => {
    serve(
      (init) =>
        new Promise((_resolve, reject) => {
          init.signal.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
        }),
    );
    const error = await openai({ timeoutMs: 20 }).complete({ messages: [{ role: "user", content: "hi" }] }).catch((e) => e);
    expect(error).toMatchObject({ kind: "timeout", message: "openai: request timed out after 20 ms" });
  });

  test("a network failure is a network error", async () => {
    serve(() => Promise.reject(Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNREFUSED" } })));
    await expect(claude().complete({ messages: [{ role: "user", content: "hi" }] })).rejects.toMatchObject({ kind: "network" });
  });

  test("a response over maxResponseBytes is refused", async () => {
    serve({ status: 200, body: { padding: "x".repeat(2000) } });
    await expect(openai({ maxResponseBytes: 500 }).complete({ messages: [{ role: "user", content: "hi" }] })).rejects.toMatchObject({ kind: "too_large" });
  });

  test("a body that is not JSON, or has no message, is a bad_response error", async () => {
    serve(() => new Response("<html>gateway</html>", { status: 200 }), { status: 200, body: { choices: [] } });
    await expect(openai().complete({ messages: [] })).rejects.toMatchObject({ kind: "bad_response" });
    await expect(openai().complete({ messages: [] })).rejects.toMatchObject({ kind: "bad_response" });
  });
});

describe("base URL checks", () => {
  test.each([
    "http://api.example.com/v1",
    "http://10.0.0.5:11434/v1",
    "ftp://api.example.com",
    "https://user:pass@api.example.com/v1",
    "https://api.example.com/v1?key=abc",
    "not a url",
  ])("refuses %s", (baseUrl) => {
    expect(() => openAiCompatible({ baseUrl, model: "m" })).toThrow(ProviderConfigError);
    expect(() => anthropic({ apiKey: ANTHROPIC_KEY, model: "m", baseUrl })).toThrow(ProviderConfigError);
  });

  test.each(["http://localhost:11434/v1", "http://127.0.0.1:1234/v1", "http://[::1]:8000/v1", "https://openrouter.example/api/v1/"])(
    "accepts %s",
    (baseUrl) => {
      expect(checkBaseUrl("x", baseUrl)).toBe(baseUrl.replace(/\/$/, ""));
    },
  );
});

describe("providersFromEnv", () => {
  test("missing config: every provider is skipped with a reason and no request is made", () => {
    const skipped = [];
    expect(providersFromEnv({ OPENAI_API_KEY: "  " }, { onSkip: (id, reason) => skipped.push([id, reason]) })).toEqual([]);
    expect(skipped).toEqual([
      ["ollama", "OLLAMA_BASE_URL is not set"],
      ["openai", "OPENAI_API_KEY is not set"],
      ["anthropic", "ANTHROPIC_API_KEY is not set"],
    ]);
    expect(requests).toEqual([]);
  });

  test("builds ollama, openai and anthropic with stable ids, default models and paid flags", () => {
    const providers = providersFromEnv({ OLLAMA_BASE_URL: "http://localhost:11434", OPENAI_API_KEY: OPENAI_KEY, ANTHROPIC_API_KEY: ANTHROPIC_KEY });
    expect(providers.map((p) => [p.id, p.kind, p.model, p.baseUrl, p.paid])).toEqual([
      ["ollama", "openai-compatible", "qwen2.5:1.5b", "http://localhost:11434/v1", false],
      ["openai", "openai-compatible", "gpt-4.1-mini", "https://api.openai.com/v1", true],
      ["anthropic", "anthropic", "claude-haiku-4-5", "https://api.anthropic.com", true],
    ]);
  });

  test("model, base URL and timeout variables override the defaults", async () => {
    const [ollama, openaiProvider, anthropicProvider] = providersFromEnv({
      OLLAMA_BASE_URL: "http://127.0.0.1:11434/v1",
      OLLAMA_MODEL: "qwen3:4b",
      OPENAI_API_KEY: OPENAI_KEY,
      OPENAI_MODEL: "small-model",
      OPENAI_BASE_URL: "https://openrouter.example/api/v1",
      ANTHROPIC_API_KEY: ANTHROPIC_KEY,
      ANTHROPIC_MODEL: "claude-test",
      PROVIDER_TIMEOUT_MS: "20",
    });
    expect([ollama.baseUrl, ollama.model, openaiProvider.baseUrl, openaiProvider.model, anthropicProvider.model]).toEqual([
      "http://127.0.0.1:11434/v1",
      "qwen3:4b",
      "https://openrouter.example/api/v1",
      "small-model",
      "claude-test",
    ]);
    serve((init) => new Promise((_r, reject) => init.signal.addEventListener("abort", () => reject(new Error("aborted")))));
    await expect(openaiProvider.complete({ messages: [] })).rejects.toMatchObject({ kind: "timeout" });
  });

  test("http to a remote host is refused, not skipped", () => {
    expect(() => providersFromEnv({ OLLAMA_BASE_URL: "http://gpu-box.example:11434" })).toThrow(ProviderConfigError);
    expect(() => providersFromEnv({ OPENAI_API_KEY: OPENAI_KEY, OPENAI_BASE_URL: "http://api.example.com/v1" })).toThrow(ProviderConfigError);
  });

  test("a bad timeout is refused", () => {
    expect(() => providersFromEnv({ PROVIDER_TIMEOUT_MS: "soon" })).toThrow("PROVIDER_TIMEOUT_MS");
  });
});

describe("key handling", () => {
  test("no key appears in any thrown error, captured log, or printed provider", async () => {
    const logged = [];
    for (const level of ["log", "info", "warn", "error", "debug"]) {
      vi.spyOn(console, level).mockImplementation((...args) => logged.push(args.map((a) => inspect(a)).join(" ")));
    }
    const leaky = { error: { message: `bad key ${OPENAI_KEY} ${ANTHROPIC_KEY}` } };
    const scenarios = [
      [() => openai(), () => ({ status: 401, body: leaky })],
      [() => openai(), () => ({ status: 429, body: leaky, headers: { "retry-after": OPENAI_KEY } })],
      [() => openai(), () => ({ status: 500, body: leaky })],
      [() => claude(), () => ({ status: 401, body: leaky })],
      [() => claude(), () => ({ status: 429, body: leaky })],
      [() => claude(), () => ({ status: 502, body: leaky })],
      [() => openai(), () => () => Promise.reject(Object.assign(new TypeError(`fetch failed ${OPENAI_KEY}`), { cause: { code: OPENAI_KEY } }))],
      [() => claude(), () => () => Promise.reject(new TypeError(`fetch failed ${ANTHROPIC_KEY}`))],
      [() => openai({ timeoutMs: 10 }), () => (init) => new Promise((_r, reject) => init.signal.addEventListener("abort", () => reject(new Error(OPENAI_KEY))))],
      [() => claude(), () => () => new Response(`not json ${ANTHROPIC_KEY}`, { status: 200 })],
      [() => openai({ maxResponseBytes: 10 }), () => ({ status: 200, body: leaky })],
    ];
    const seen = [];
    for (const [make, reply] of scenarios) {
      serve(reply());
      const provider = make();
      seen.push(inspect(provider), JSON.stringify(provider), String(provider));
      const error = await provider.complete({ messages: [{ role: "user", content: "hi" }] }).catch((e) => e);
      expect(error).toBeInstanceOf(ProviderError);
      seen.push(error.message, String(error.stack), JSON.stringify(error), inspect(error));
    }
    for (const env of [
      { OPENAI_API_KEY: OPENAI_KEY, OPENAI_BASE_URL: "http://api.example.com/v1" },
      { ANTHROPIC_API_KEY: ANTHROPIC_KEY, ANTHROPIC_BASE_URL: `https://${ANTHROPIC_KEY}:x@api.example.com` },
      { OPENAI_API_KEY: OPENAI_KEY, OPENAI_BASE_URL: `https://api.example.com/v1?key=${OPENAI_KEY}` },
    ]) {
      const error = (() => {
        try {
          providersFromEnv(env);
        } catch (e) {
          return e;
        }
      })();
      expect(error).toBeInstanceOf(ProviderConfigError);
      seen.push(error.message, String(error.stack), inspect(error));
    }
    const providers = providersFromEnv({ OPENAI_API_KEY: OPENAI_KEY, ANTHROPIC_API_KEY: ANTHROPIC_KEY });
    seen.push(inspect(providers, { depth: 5 }), JSON.stringify(providers));
    const all = [...seen, ...logged].join("\n");
    expect(all).not.toContain(OPENAI_KEY);
    expect(all).not.toContain(ANTHROPIC_KEY);
    expect(all).not.toContain("NOT-A-REAL-KEY");
  });

  test("redactHeaders hides Authorization and x-api-key for printing", () => {
    expect(redactHeaders({ authorization: `Bearer ${OPENAI_KEY}`, "x-api-key": ANTHROPIC_KEY, "content-type": "application/json" })).toEqual({
      authorization: "[REDACTED]",
      "x-api-key": "[REDACTED]",
      "content-type": "application/json",
    });
  });

  test("recorded fixtures hold no request headers or key-like values", () => {
    for (const name of ["openai.json", "anthropic.json"]) {
      const text = readFileSync(new URL(name, fixturesUrl), "utf8");
      expect(text).not.toMatch(/authorization|x-api-key|bearer|sk-[a-z0-9-]{8,}/i);
      for (const exchange of Object.values(JSON.parse(text)).filter((v) => typeof v === "object")) {
        expect(Object.keys(exchange.request).sort()).toEqual(["body", "path"]);
      }
    }
  });
});

describe("configuration limits", () => {
  test("a base URL with an empty query or fragment marker is refused", () => {
    expect(() => openAiCompatible({ baseUrl: "https://api.example.com/v1?", model: "m" })).toThrow(/query or fragment/);
    expect(() => openAiCompatible({ baseUrl: "https://api.example.com/v1#", model: "m" })).toThrow(/query or fragment/);
  });

  test("a timeout above what setTimeout accepts is refused, in the environment and in the factories", () => {
    expect(() => providersFromEnv({ OLLAMA_BASE_URL: "http://localhost:11434", PROVIDER_TIMEOUT_MS: "99999999999" })).toThrow(/from 1 to 2147483647/);
    expect(() => openAiCompatible({ baseUrl: "http://localhost:11434/v1", model: "m", timeoutMs: 99999999999 })).toThrow(/timeout/);
    expect(() => anthropic({ apiKey: ANTHROPIC_KEY, model: "m", timeoutMs: 0 })).toThrow(/timeout/);
  });

  test("a key that cannot be sent in a header is refused with a clear message that does not contain the key", () => {
    const bad = "sk-test\nINJECTED";
    for (const make of [() => openAiCompatible({ baseUrl: "https://api.example.com/v1", apiKey: bad, model: "m" }), () => anthropic({ apiKey: bad, model: "m" })]) {
      let message = "";
      try {
        make();
      } catch (e) {
        message = String(e?.message);
      }
      expect(message).toMatch(/cannot be sent in a header/);
      expect(message).not.toContain("INJECTED");
    }
  });
});
