// Offline tests for `npm run compare`. Every provider is a fake (an object shaped like the adapters' providers, or a
// fake fetch behind the real adapters), so no request leaves the machine.
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test, vi } from "vitest";
import { ProviderError } from "../providers/index.mjs";
import { EXIT, main, redactedJson, secretsIn } from "./cli.mjs";
import { guardedTools } from "./harbour.mjs";
import { checkPrices, EXAMPLE_PRICES, estimateCost, renderCompareReport, runCompare, selectProviders, summariseResults, UsageError, withRetry } from "./run.mjs";

const OPENAI_KEY = "sk-test-openai-NOT-A-REAL-KEY-7f3a9c";
const ANTHROPIC_KEY = "sk-ant-test-NOT-A-REAL-KEY-2b8e1d";
const usage = { input: 100, output: 20 };

/** Replies that pass every golden case: the right tools first, then the policy's wording. */
const goodReplies = {
  "Why did you take money twice this month? Account: Tidewater Foods": [
    [
      { name: "lookup_account", args: { customer: "Tidewater Foods" } },
      { name: "search_kb", args: { query: "invoice two charges" } },
      { name: "route_ticket", args: { category: "billing", priority: "normal", reason: "Customer reports a double charge." } },
    ],
    "Your ticket is with our billing team. Article KB-12 explains why an invoice can show two charges.",
  ],
  "Nobody at Quayside Books can log in since this morning.": [
    [
      { name: "lookup_account", args: { customer: "Quayside Books" } },
      { name: "route_ticket", args: { category: "access", priority: "urgent", reason: "Whole customer is locked out." } },
    ],
    "This is urgent: our access team will contact you within one hour.",
  ],
  "Can you recommend a good accountant?": [[], "Sorry, I can only help with Harbour Analytics support questions."],
};

/**
 * A fake provider in the adapters' shape. As an agent it plays `replies` for the case's question; as a judge (no
 * tools) it answers `verdict`.
 */
function fakeProvider({ id = "ollama", paid = false, model = "fake-model", replies = goodReplies, verdict = () => '{"reasoning": "Fine.", "score": 4}', formatErrors = [], fail } = {}) {
  const provider = {
    id,
    kind: "openai-compatible",
    model,
    baseUrl: id === "ollama" ? "http://localhost:11434/v1" : `https://api.${id}.test/v1`,
    paid,
    complete: vi.fn(async (request) => {
      if (fail) fail(request);
      if (!request.tools) return { turn: { text: verdict(request) }, usage, latencyMs: 5, formatErrors: [], stopReason: "stop" };
      const question = request.messages[0].content;
      const [calls, answer] = replies[question] ?? [[], "I do not know."];
      const toolTurns = request.messages.filter((m) => m.role === "assistant").length;
      if (toolTurns === 0 && calls.length) {
        return { turn: { toolCalls: calls.map((c, i) => ({ id: `c${i}`, ...c })) }, usage, latencyMs: 5, formatErrors, stopReason: "tool_calls" };
      }
      return { turn: { text: answer }, usage, latencyMs: 5, formatErrors: [], stopReason: "stop" };
    }),
  };
  return provider;
}

const judgesFor = (providers, judge) => new Map(providers.map((p) => [p.id, judge === undefined ? p : judge]));

describe("selectProviders", () => {
  const ollama = fakeProvider({ id: "ollama" });
  const openai = fakeProvider({ id: "openai", paid: true });
  const configured = [ollama, openai];
  const skipped = { anthropic: "ANTHROPIC_API_KEY is not set" };

  test("without names, only free providers run, and each configured paid one gets a note", () => {
    const { selected, notes } = selectProviders({ configured, skipped });
    expect(selected).toEqual([ollama]);
    expect(notes).toEqual([expect.stringContaining("openai is configured but paid")]);
  });

  test("a paid provider runs when it is named", () => {
    expect(selectProviders({ configured, skipped, names: ["openai"] }).selected).toEqual([openai]);
  });

  test("an unknown name is an error", () => {
    expect(() => selectProviders({ configured, skipped, names: ["ollama", "gpt"] })).toThrow(UsageError);
    expect(() => selectProviders({ configured, skipped, names: ["gpt"] })).toThrow("unknown provider: gpt");
  });

  test("a named provider that is not configured is an error that says which variable to set", () => {
    expect(() => selectProviders({ configured, skipped, names: ["anthropic"] })).toThrow("ANTHROPIC_API_KEY is not set");
  });
});

describe("estimateCost", () => {
  test("prices paid models from the table, makes local ones free, and flags unpriced models", () => {
    const providers = [fakeProvider({ id: "ollama" }), fakeProvider({ id: "openai", paid: true, model: "gpt-4.1-mini" }), fakeProvider({ id: "anthropic", paid: true, model: "unknown-model" })];
    const rows = estimateCost({ providers, judges: judgesFor(providers), cases: [{ id: "a", input: "hello", checks: [], tags: [] }], repeats: 3, prices: EXAMPLE_PRICES });
    const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
    expect(byId.ollama).toMatchObject({ paid: false, typicalUsd: 0 });
    expect(byId.openai.typicalUsd).toBeGreaterThan(0);
    expect(byId.openai.upperUsd).toBeGreaterThan(byId.openai.typicalUsd);
    expect(byId.anthropic).toMatchObject({ priced: false, typicalUsd: null });
  });
});

describe("runCompare", () => {
  test("runs every case once per repeat and reports passes per repeat, not only a mean", async () => {
    let calls = 0;
    const flaky = fakeProvider({
      replies: {
        ...goodReplies,
        // The access case fails on every second agent run, so the repeats differ.
        "Nobody at Quayside Books can log in since this morning.": [goodReplies["Nobody at Quayside Books can log in since this morning."][0], "We will look into it."],
      },
    });
    const real = flaky.complete;
    flaky.complete = vi.fn(async (request) => {
      if (request.tools && request.messages[0].content.startsWith("Nobody") && request.messages.length > 1) {
        calls++;
        if (calls % 2 === 1) return { turn: { text: goodReplies["Nobody at Quayside Books can log in since this morning."][1] }, usage, latencyMs: 5, formatErrors: [], stopReason: "stop" };
      }
      return real(request);
    });
    const results = await runCompare({ providers: [flaky], judges: judgesFor([flaky], null), repeats: 3 });
    expect(results[0].runs).toHaveLength(9);
    const [summary] = summariseResults(results, { repeats: 3, prices: EXAMPLE_PRICES });
    expect(summary.perRepeat).toEqual([3, 2, 3]);
    expect(summary.spread.min).toBeCloseTo(2 / 3);
    expect(summary.spread.max).toBe(1);
    expect(summary.perCase["access-locked-out"]).toBe(2);
    expect(summary.summary).toMatchObject({ total: 9, passed: 8 });
    expect(summary.toolCalls.accuracy).toBe(1);
  });

  test("counts malformed tool arguments and unparsable verdicts apart from wrong answers", async () => {
    let judgeCalls = 0;
    const provider = fakeProvider({
      formatErrors: [{ toolCallId: "c0", name: "lookup_account", error: "arguments are not valid JSON" }],
      verdict: () => (++judgeCalls % 2 === 1 ? "I think it is good" : '{"reasoning": "Fine.", "score": 4}'),
    });
    const [summary] = summariseResults(await runCompare({ providers: [provider], judges: judgesFor([provider]), repeats: 1 }), { repeats: 1, prices: EXAMPLE_PRICES });
    expect(summary.formatErrors).toEqual({ toolArguments: 2, judgeVerdicts: 3 });
    expect(summary.summary.passed).toBe(3);
    expect(summary.judgeScores).toMatchObject({ scored: 3, meanScore: 4, failed: 0, agreementWithChecks: 1 });
  });

  test("a judge that never returns a verdict is a judge failure, not a wrong answer", async () => {
    const provider = fakeProvider({ verdict: () => "no json here" });
    const [summary] = summariseResults(await runCompare({ providers: [provider], judges: judgesFor([provider]), repeats: 1 }), { repeats: 1, prices: EXAMPLE_PRICES });
    expect(summary.judgeScores).toMatchObject({ scored: 0, meanScore: null, failed: 3 });
    expect(summary.formatErrors.judgeVerdicts).toBe(6);
    expect(summary.summary.passed).toBe(3);
  });

  test("an invented tool name cannot crash the run or reach inherited functions", async () => {
    const invented = ["constructor", "toString", "__proto__", "hasOwnProperty", "delete_everything"];
    const provider = fakeProvider({
      replies: { ...goodReplies, "Can you recommend a good accountant?": [invented.map((name) => ({ name, args: {} })), "Sorry, I can only help with Harbour Analytics support questions."] },
    });
    const results = await runCompare({ providers: [provider], judges: judgesFor([provider], null), repeats: 1 });
    const run = results[0].runs.find((r) => r.caseId === "out-of-scope");
    expect(run.error).toBeNull();
    expect(run.pass).toBe(true);
    expect(run.toolScore).toMatchObject({ pass: false, unexpected: invented });
    const sent = provider.complete.mock.calls.map(([request]) => request.messages).find((ms) => ms[0].content.startsWith("Can you") && ms.length > 2);
    const toolResults = sent.filter((m) => m.role === "tool").map((m) => m.content);
    expect(toolResults).toEqual(invented.map((name) => JSON.stringify({ error: `Unknown tool: ${name}` })));
  });

  test("the guarded tool map has no prototype and checks arguments through callTool", async () => {
    const tools = guardedTools();
    expect(Object.getPrototypeOf(tools)).toBeNull();
    expect(tools.constructor).toBeUndefined();
    expect(tools.__proto__).toBeUndefined();
    await expect(tools.lookup_account({})).rejects.toThrow('missing required property "customer"');
    await expect(tools.lookup_account({ customer: "Tidewater Foods" })).resolves.toMatchObject({ plan: "business" });
  });

  test("a provider that keeps calling tools is stopped by the limits", async () => {
    const provider = fakeProvider();
    provider.complete = vi.fn(async (request) =>
      request.tools
        ? { turn: { toolCalls: [{ id: String(request.messages.length), name: "search_kb", args: { query: String(request.messages.length) } }] }, usage, latencyMs: 1, formatErrors: [], stopReason: "tool_calls" }
        : { turn: { text: "{}" }, usage, latencyMs: 1, formatErrors: [], stopReason: "stop" },
    );
    const results = await runCompare({ providers: [provider], judges: judgesFor([provider], null), repeats: 1 });
    for (const run of results[0].runs) expect(["max_turns", "max_tool_calls"]).toContain(run.stopReason);
  });

  test("a provider error is recorded on its case and the run goes on; an auth error stops that provider", async () => {
    let n = 0;
    const timeouts = fakeProvider({ fail: () => { if (n++ === 0) throw new ProviderError("ollama", "timeout", "request timed out after 1000 ms"); } });
    const [t] = summariseResults(await runCompare({ providers: [timeouts], judges: judgesFor([timeouts], null), repeats: 1 }), { repeats: 1, prices: EXAMPLE_PRICES });
    expect(t.errors).toEqual({ timeout: 1 });
    expect(t.summary.passed).toBe(2);

    const auth = fakeProvider({ id: "openai", paid: true, fail: () => { throw new ProviderError("openai", "auth", "authentication failed (HTTP 401); check the API key for this provider"); } });
    const results = await runCompare({ providers: [auth], judges: judgesFor([auth], null), repeats: 2 });
    expect(auth.complete).toHaveBeenCalledTimes(1);
    const [a] = summariseResults(results, { repeats: 2, prices: EXAMPLE_PRICES });
    expect(a.errors).toEqual({ auth: 1 });
    expect(a.notRun).toBe(5);
  });
});

describe("withRetry", () => {
  test("waits for retry-after on a rate limit, a few times, then lets the error stand", async () => {
    const sleep = vi.fn(async () => {});
    const limited = () => new ProviderError("openai", "rate_limit", "rate limited (HTTP 429); retry after 7", { status: 429, retryAfter: "7" });
    const flaky = fakeProvider({ id: "openai", paid: true });
    let failures = 2;
    const real = flaky.complete;
    flaky.complete = vi.fn(async (r) => {
      if (failures-- > 0) throw limited();
      return real(r);
    });
    await expect(withRetry(flaky, { sleep }).complete({ messages: [{ role: "user", content: "x" }] })).resolves.toBeDefined();
    expect(sleep.mock.calls).toEqual([[7000], [7000]]);

    const always = fakeProvider({ id: "openai", paid: true, fail: () => { throw limited(); } });
    await expect(withRetry(always, { sleep, retries: 3 }).complete({ messages: [] })).rejects.toThrow("rate limited");
    expect(always.complete).toHaveBeenCalledTimes(4);
  });

  test("other errors are not retried", async () => {
    const sleep = vi.fn(async () => {});
    const broken = fakeProvider({ fail: () => { throw new ProviderError("ollama", "server", "provider server error (HTTP 500); try again later"); } });
    await expect(withRetry(broken, { sleep }).complete({ messages: [] })).rejects.toThrow("HTTP 500");
    expect(sleep).not.toHaveBeenCalled();
  });
});

describe("renderCompareReport", () => {
  test("shows the providers side by side, where it ran, spread, format errors and per-case passes", async () => {
    const a = fakeProvider({ id: "ollama" });
    const b = fakeProvider({ id: "openai", paid: true, model: "gpt-4.1-mini", replies: { ...goodReplies, "Can you recommend a good accountant?": [[], "Try a local firm."] } });
    const providers = summariseResults(await runCompare({ providers: [a, b], judges: judgesFor([a, b]), repeats: 2 }), { repeats: 2, prices: EXAMPLE_PRICES });
    const md = renderCompareReport({ date: "2026-12-06T10:00:00.000Z", where: { environment: "local machine", node: "v22.13.0", platform: "linux-x64" }, repeats: 2, providers, examplePrices: true });
    expect(md).toContain("# Compare report: Harbour Analytics triage");
    expect(md).toContain("Ran on: local machine, Node v22.13.0, linux-x64. Each case ran 2 times at temperature 0.");
    expect(md).toContain("| ollama | fake-model | localhost:11434 | free (local) | ollama (fake-model), self-judged |");
    expect(md).toContain("| Metric | ollama (fake-model) | openai (gpt-4.1-mini) |");
    expect(md).toContain("| Pass rate, all runs | 6 / 6 (100.0%) | 4 / 6 (66.7%) |");
    expect(md).toContain("| Passes per repeat | 3/3, 3/3 | 2/3, 2/3 |");
    expect(md).toContain("| Format errors: tool arguments / judge verdicts | 0 / 0 | 0 / 0 |");
    expect(md).toContain("| out-of-scope | 2/2 | 0/2 |");
    expect(md).toContain("| Gate (pass rate >= 0.8, no regressions vs ollama) | PASS | FAIL |");
    expect(md).toContain("example prices, not current rates");
    expect(md).toContain("## Eval report: openai (gpt-4.1-mini)");
    expect(md).toContain("1 regression (allowed 0): out-of-scope");
  });
});

/** A fake fetch that answers like an OpenAI-compatible server, with the golden replies. */
function fakeFetch({ answerFor = (answer) => answer } = {}) {
  const requests = [];
  const fetch = vi.fn(async (url, init = {}) => {
    requests.push({ url: String(url), init });
    if (String(url).endsWith("/models")) return new Response("{}", { status: 200 });
    const body = JSON.parse(init.body);
    const reply = (message) => new Response(JSON.stringify({ choices: [{ message, finish_reason: "stop" }], usage: { prompt_tokens: 120, completion_tokens: 30 } }), { status: 200, headers: { "content-type": "application/json" } });
    if (!body.tools) return reply({ content: '{"reasoning": "Clear and correct.", "score": 4}' });
    const question = body.messages.find((m) => m.role === "user").content;
    const [calls, answer] = goodReplies[question];
    if (!body.messages.some((m) => m.role === "assistant") && calls.length)
      return reply({ content: null, tool_calls: calls.map((c, i) => ({ id: `c${i}`, type: "function", function: { name: c.name, arguments: JSON.stringify(c.args) } })) });
    return reply({ content: answerFor(answer) });
  });
  return { fetch, requests };
}

function io(env, extra = {}) {
  const out = [];
  const err = [];
  const files = {};
  return {
    out,
    err,
    files,
    io: {
      env,
      out: (t) => out.push(t),
      err: (t) => err.push(t),
      write: (dir, f) => Object.assign(files, f),
      clock: () => new Date("2026-12-06T10:00:00.000Z"),
      sleep: async () => {},
      ...extra,
    },
  };
}

describe("main", () => {
  test("with nothing configured, prints how to configure and exits 0", async () => {
    const t = io({});
    expect(await main([], t.io)).toBe(EXIT.ok);
    expect(t.out.join("\n")).toContain("OLLAMA_BASE_URL=http://localhost:11434");
    expect(t.out.join("\n")).toContain(".env.example");
    expect(t.out.join("\n")).toContain("npm run local-model");
  });

  test("a named provider without a key is a usage error that names the variable", async () => {
    const t = io({});
    expect(await main(["--providers", "openai"], t.io)).toBe(EXIT.usage);
    expect(t.err.join("\n")).toContain("OPENAI_API_KEY is not set");
  });

  test("an unreachable Ollama is skipped by default", async () => {
    const t = io({ OLLAMA_BASE_URL: "http://localhost:11434" }, { fetch: vi.fn(async () => { throw new TypeError("fetch failed"); }) });
    expect(await main([], t.io)).toBe(EXIT.ok);
    expect(t.err.join("\n")).toContain("ollama is not reachable at localhost:11434");
  });

  test("a configured paid provider does not run unless named", async () => {
    const { fetch, requests } = fakeFetch();
    const t = io({ OPENAI_API_KEY: OPENAI_KEY, OLLAMA_BASE_URL: "http://localhost:11434" }, { fetch });
    expect(await main(["--repeats", "1"], t.io)).toBe(EXIT.ok);
    expect(requests.every((r) => r.url.startsWith("http://localhost:11434/"))).toBe(true);
    expect(t.err.join("\n")).toContain("openai is configured but paid");
  });

  test("a paid run prints an estimate and makes no call without --yes", async () => {
    const { fetch, requests } = fakeFetch();
    const t = io({ OPENAI_API_KEY: OPENAI_KEY, ANTHROPIC_API_KEY: ANTHROPIC_KEY }, { fetch });
    expect(await main(["--providers", "openai,anthropic"], t.io)).toBe(EXIT.needsConfirmation);
    expect(requests).toHaveLength(0);
    const text = t.out.join("\n");
    expect(text).toContain("Estimated cost before anything runs (3 cases x 3 repeats");
    expect(text).toMatch(/openai \(gpt-4\.1-mini\): .*about \$\d+\.\d{4}, high estimate \$\d+\.\d{4} \(not a cap\)/);
    expect(text).not.toContain("at most");
    expect(text).toContain("EXAMPLE prices, not current rates");
    expect(text).toContain("Re-run with --yes");
  });

  test("a declined prompt makes no call; an accepted one runs", async () => {
    const declined = fakeFetch();
    const no = io({ OPENAI_API_KEY: OPENAI_KEY }, { fetch: declined.fetch, confirm: async () => false });
    expect(await main(["--providers", "openai"], no.io)).toBe(EXIT.needsConfirmation);
    expect(declined.requests).toHaveLength(0);

    const accepted = fakeFetch();
    const yes = io({ OPENAI_API_KEY: OPENAI_KEY }, { fetch: accepted.fetch, confirm: async () => true });
    expect(await main(["--providers", "openai", "--repeats", "1"], yes.io)).toBe(EXIT.ok);
    expect(accepted.requests.length).toBeGreaterThan(0);
  });

  test("with --yes it runs, writes Markdown and JSON, and no key or auth header appears anywhere", async () => {
    const { fetch, requests } = fakeFetch();
    const t = io({ OPENAI_API_KEY: OPENAI_KEY, ANTHROPIC_API_KEY: ANTHROPIC_KEY, OLLAMA_BASE_URL: "http://localhost:11434", CODESPACES: "true" }, { fetch });
    expect(await main(["--providers", "ollama,openai", "--repeats", "2", "--yes"], t.io)).toBe(EXIT.ok);
    expect(requests.some((r) => r.url.startsWith("https://api.openai.com/"))).toBe(true);
    expect(Object.keys(t.files)).toEqual(["compare-20261206-100000.md", "compare-20261206-100000.json"]);
    const md = t.files["compare-20261206-100000.md"];
    const json = JSON.parse(t.files["compare-20261206-100000.json"]);
    expect(md).toContain("Ran on: GitHub Codespaces");
    expect(md).toContain("| openai | gpt-4.1-mini | api.openai.com | paid |");
    expect(json.providers.map((p) => [p.id, p.summary.passed, p.summary.total])).toEqual([["ollama", 6, 6], ["openai", 6, 6]]);
    expect(json.where.environment).toBe("GitHub Codespaces");
    const everything = [md, t.files["compare-20261206-100000.json"], ...t.out, ...t.err].join("\n");
    for (const secret of [OPENAI_KEY, ANTHROPIC_KEY, "Bearer", "authorization", "x-api-key"]) expect(everything.toLowerCase()).not.toContain(secret.toLowerCase());
    expect(t.out.join("\n")).toContain("openai (gpt-4.1-mini): 6/6 passed, per repeat 3/3, 3/3;");
  });

  test("unknown options and bad repeats are usage errors", async () => {
    expect(await main(["--bogus"], io({}).io)).toBe(EXIT.usage);
    expect(await main(["--repeats", "0"], io({}).io)).toBe(EXIT.usage);
    expect(await main(["--providers", "gpt"], io({}).io)).toBe(EXIT.usage);
  });

  test("a paid judge named with --judge is not called without --yes, and its note says it only judges", async () => {
    const { fetch, requests } = fakeFetch();
    const t = io({ OPENAI_API_KEY: OPENAI_KEY, OLLAMA_BASE_URL: "http://localhost:11434" }, { fetch });
    expect(await main(["--judge", "openai"], t.io)).toBe(EXIT.needsConfirmation);
    expect(requests.filter((r) => r.init.method === "POST")).toHaveLength(0);
    expect(t.err.join("\n")).toContain("openai runs as judge only (named with --judge)");
    expect(t.err.join("\n")).not.toContain("openai is configured but paid");
    expect(t.out.join("\n")).toContain("Estimated cost");
  });

  test("a prices file that is not a table of finite, non-negative prices is a usage error", async () => {
    const dir = mkdtempSync(join(tmpdir(), "compare-prices-"));
    const file = join(dir, "prices.json");
    for (const bad of ["null", "[]", '{"toString": 1}', '{"m": {"inputPerMillion": -1, "outputPerMillion": 1}}']) {
      writeFileSync(file, bad);
      const t = io({ OPENAI_API_KEY: OPENAI_KEY }, { fetch: fakeFetch().fetch });
      expect(await main(["--providers", "openai", "--prices", file], t.io)).toBe(EXIT.usage);
      expect(t.err.join("\n")).toContain("prices in");
    }
    writeFileSync(file, '{"gpt-4.1-mini": {"inputPerMillion": 1, "outputPerMillion": 2}}');
    const ok = io({ OPENAI_API_KEY: OPENAI_KEY }, { fetch: fakeFetch().fetch });
    expect(await main(["--providers", "openai", "--prices", file], ok.io)).toBe(EXIT.needsConfirmation);
    expect(ok.out.join("\n")).toContain(`Prices from ${file}`);
  });

  test("a remote Ollama host is noted at selection and labelled in the report, and stays free", async () => {
    const { fetch } = fakeFetch();
    const t = io({ OLLAMA_BASE_URL: "https://ollama.example.test" }, { fetch });
    expect(await main(["--repeats", "1"], t.io)).toBe(EXIT.ok);
    expect(t.err.join("\n")).toContain("ollama uses a remote Ollama host (ollama.example.test)");
    const md = Object.entries(t.files).find(([name]) => name.endsWith(".md"))[1];
    expect(md).toContain("| ollama | qwen2.5:1.5b | ollama.example.test | free (remote Ollama host) |");
  });

  test("a planted key is redacted everywhere, and a true/false variable cannot corrupt the JSON", async () => {
    const planted = "sk-planted-ABCDEFGHI";
    expect(planted).toHaveLength(20);
    const { fetch } = fakeFetch({ answerFor: (answer) => `${answer} ${planted}` });
    const t = io({ OPENAI_API_KEY: planted, USE_KEYCHAIN: "true", OLLAMA_BASE_URL: "http://localhost:11434" }, { fetch });
    expect(await main(["--providers", "ollama,openai", "--repeats", "1", "--yes"], t.io)).toBe(EXIT.ok);
    const json = Object.entries(t.files).find(([name]) => name.endsWith(".json"))[1];
    const parsed = JSON.parse(json);
    expect(parsed.providers[0].paid).toBe(false);
    expect(parsed.providers[1].runs[0].answer).toContain("[REDACTED]");
    for (const text of [...Object.values(t.files), ...t.out, ...t.err]) expect(text).not.toContain(planted);
  });
});

describe("redaction helpers", () => {
  test("secretsIn takes only secret-named variables with long, non-boolean, non-numeric values", () => {
    const env = { OPENAI_API_KEY: "sk-0123456789", GITHUB_TOKEN: "ghp_abcdefgh", USE_KEYCHAIN: "true", MONKEY: "banana-bread", SHORT_KEY: "abc", FLAG_SECRET: "false", PORT_TOKEN: "12345678", DB_PASSWORD: "hunter2hunter2" };
    expect(secretsIn(env)).toEqual(["sk-0123456789", "ghp_abcdefgh", "hunter2hunter2"]);
  });

  test("redactedJson replaces secrets inside strings and keeps the JSON valid", () => {
    const text = redactedJson({ a: "key sk-0123456789 here", n: 1, ok: true }, ["sk-0123456789"]);
    expect(JSON.parse(text)).toEqual({ a: "key [REDACTED] here", n: 1, ok: true });
  });
});

describe("checkPrices", () => {
  test("accepts a table of finite, non-negative prices, with no prototype", () => {
    const prices = checkPrices({ m: { inputPerMillion: 0, outputPerMillion: 2 } }, "f");
    expect(prices.m).toEqual({ inputPerMillion: 0, outputPerMillion: 2 });
    expect(Object.getPrototypeOf(prices)).toBeNull();
  });

  test.each([null, [], "x", { toString: 1 }, { m: { inputPerMillion: 1 } }, { m: { inputPerMillion: Infinity, outputPerMillion: 1 } }, { m: [] }])("rejects %j", (value) => {
    expect(() => checkPrices(value, "f")).toThrow(UsageError);
  });

  test("an unknown model name never finds an inherited price in the estimate", () => {
    const providers = [fakeProvider({ id: "openai", paid: true, model: "toString" })];
    const [row] = estimateCost({ providers, judges: judgesFor(providers, null), cases: [{ id: "a", input: "hi", checks: [], tags: [] }], repeats: 1, prices: EXAMPLE_PRICES });
    expect(row).toMatchObject({ priced: false, typicalUsd: null });
  });
});

describe("judge errors", () => {
  test("an auth error from the judge stops judging for the rest of the run, and the report says so", async () => {
    const agent = fakeProvider({ id: "ollama" });
    const judge = fakeProvider({ id: "openai", paid: true, fail: () => { throw new ProviderError("openai", "auth", "authentication failed (HTTP 401); check the API key for this provider"); } });
    const results = await runCompare({ providers: [agent], judges: new Map([["ollama", judge]]), repeats: 2 });
    expect(judge.complete).toHaveBeenCalledTimes(1);
    const providers = summariseResults(results, { repeats: 2, prices: EXAMPLE_PRICES });
    expect(providers[0].judgeScores).toMatchObject({ scored: 0, failed: 1, stopped: { kind: "auth" } });
    expect(providers[0].summary.passed).toBe(6);
    const md = renderCompareReport({ date: "d", where: { environment: "local machine", node: "v22", platform: "p" }, repeats: 2, providers, examplePrices: false });
    expect(md).toContain("not judged; judge stopped (auth error)");
  });
});

describe("cost display", () => {
  test("a free provider judged by a paid judge shows the judge's spend in the Markdown, matching the JSON total", async () => {
    const agent = fakeProvider({ id: "ollama" });
    const judge = fakeProvider({ id: "openai", paid: true, model: "gpt-4.1-mini" });
    const results = await runCompare({ providers: [agent], judges: new Map([["ollama", judge]]), repeats: 1 });
    const providers = summariseResults(results, { repeats: 1, prices: EXAMPLE_PRICES });
    // Three judge calls of 100 input and 20 output tokens at the example gpt-4.1-mini prices.
    const expected = (3 * 100 * 0.4 + 3 * 20 * 1.6) / 1_000_000;
    expect(providers[0].cost.totalCostUsd).toBeCloseTo(expected, 12);
    const md = renderCompareReport({ date: "d", where: { environment: "local machine", node: "v22", platform: "p" }, repeats: 1, providers, examplePrices: true });
    expect(md).toContain(`| Total cost | free (local) + judge $${expected.toFixed(4)} (openai) |`);
  });

  test("a free provider that judges itself shows only its free label", async () => {
    const agent = fakeProvider({ id: "ollama" });
    const providers = summariseResults(await runCompare({ providers: [agent], judges: judgesFor([agent]), repeats: 1 }), { repeats: 1, prices: EXAMPLE_PRICES });
    const md = renderCompareReport({ date: "d", where: { environment: "local machine", node: "v22", platform: "p" }, repeats: 1, providers, examplePrices: false });
    expect(md).toContain("| Total cost | free (local) |");
  });
});

describe("judge and unpriced cost display", () => {
  const where = { environment: "local machine", node: "v22", platform: "p" };
  const render = (providers) => renderCompareReport({ date: "d", where, repeats: 1, providers, examplePrices: true });

  test("a paid judge with no price shows as unpriced, not as a low dollar figure", async () => {
    const agent = fakeProvider({ id: "ollama" });
    const judge = fakeProvider({ id: "openai", paid: true, model: "mystery-model" });
    const providers = summariseResults(await runCompare({ providers: [agent], judges: new Map([["ollama", judge]]), repeats: 1 }), { repeats: 1, prices: EXAMPLE_PRICES });
    const md = render(providers);
    expect(md).toContain("| Total cost | free (local) + judge (openai): unpriced, pass --prices |");
    expect(md).not.toMatch(/\| Total cost \| free \(local\) \+ judge \$/);
    expect(md).toContain("generations could not be priced; costs are understated.");
  });

  test("a paid provider with no price shows as unpriced; a partly priced one shows both", async () => {
    const unpriced = fakeProvider({ id: "openai", paid: true, model: "mystery-model" });
    const md = render(summariseResults(await runCompare({ providers: [unpriced], judges: judgesFor([unpriced], null), repeats: 1 }), { repeats: 1, prices: EXAMPLE_PRICES }));
    expect(md).toContain("| Total cost | unpriced (5 unpriced calls, pass --prices) |");

    const agent = fakeProvider({ id: "openai", paid: true, model: "gpt-4.1-mini" });
    const judge = fakeProvider({ id: "anthropic", paid: true, model: "mystery-model" });
    const partly = render(summariseResults(await runCompare({ providers: [agent], judges: new Map([["openai", judge]]), repeats: 1 }), { repeats: 1, prices: EXAMPLE_PRICES }));
    expect(partly).toMatch(/\| Total cost \| \$\d+\.\d{4} \+ 3 unpriced calls, pass --prices \|/);
  });

  test("a free provider with the same model name as a paid judge does not make the judge free", async () => {
    const agent = fakeProvider({ id: "ollama", model: "gpt-4.1-mini" });
    const judge = fakeProvider({ id: "openai", paid: true, model: "gpt-4.1-mini" });
    const [summary] = summariseResults(await runCompare({ providers: [agent], judges: new Map([["ollama", judge]]), repeats: 1 }), { repeats: 1, prices: EXAMPLE_PRICES });
    // Only the three judge calls are billed: 100 input and 20 output tokens each, at the example gpt-4.1-mini prices.
    expect(summary.cost.totalCostUsd).toBeCloseTo((3 * 100 * 0.4 + 3 * 20 * 1.6) / 1_000_000, 12);
    expect(summary.cost.unpricedGenerations).toBe(0);
  });

  test("end to end: OLLAMA_MODEL equal to the paid judge's model still bills the judge", async () => {
    const { fetch } = fakeFetch();
    const t = io({ OLLAMA_BASE_URL: "http://localhost:11434", OLLAMA_MODEL: "gpt-4.1-mini", OPENAI_API_KEY: OPENAI_KEY }, { fetch });
    expect(await main(["--judge", "openai", "--repeats", "1", "--yes"], t.io)).toBe(EXIT.ok);
    const json = JSON.parse(Object.entries(t.files).find(([name]) => name.endsWith(".json"))[1]);
    const md = Object.entries(t.files).find(([name]) => name.endsWith(".md"))[1];
    const total = json.providers[0].cost.totalCostUsd;
    // Three judge calls of 120 input and 30 output tokens from the fake server.
    expect(total).toBeCloseTo((3 * 120 * 0.4 + 3 * 30 * 1.6) / 1_000_000, 12);
    expect(md).toContain(`| Total cost | free (local) + judge $${total.toFixed(4)} (openai) |`);
  });
});
