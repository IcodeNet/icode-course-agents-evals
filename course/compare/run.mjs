// @ts-check
// The core of `npm run compare`: choose providers, estimate cost, run the agent, checks, tool-call scoring and judge
// for every golden case and repeat, and build one side-by-side report. Every scoring rule is the course's own
// solution code; this file only wires it to real models. It does no file or console I/O (see cli.mjs).
import { asJudge, asModel, redact } from "../providers/index.mjs";
import { runAgent } from "../exercises/12/solution/index.ts";
import { gradeCase } from "../exercises/30/solution/index.ts";
import { extractToolCalls, scoreToolCalls } from "../exercises/31/solution/index.ts";
import { compareRuns, gate, summarise } from "../exercises/32/solution/index.ts";
import { buildJudgePrompt, helpfulness, parseVerdict } from "../exercises/40/solution/index.ts";
import { cohensKappa, percentAgreement } from "../exercises/41/solution/index.ts";
import { aggregate, generationCost } from "../exercises/51/solution/index.ts";
import { escapeCell, formatDuration, formatUsd, renderReport } from "../exercises/52/solution/index.ts";
import { expectations, golden, guardedTools, SYSTEM_PROMPT, toolDefinitions } from "./harbour.mjs";

/** @typedef {import("../providers/index.mjs").Provider} Provider */
/** @typedef {import("../providers/index.mjs").CallRecord} CallRecord */
/** @typedef {import("../exercises/30/solution/index.ts").GoldenCase} GoldenCase */
/** @typedef {import("../exercises/51/solution/index.ts").Prices} Prices */
/** @typedef {import("../exercises/51/solution/index.ts").Trace} Trace */
/** @typedef {import("../exercises/51/solution/index.ts").Observation} Observation */
/** @typedef {import("../exercises/12/solution/index.ts").Limits} Limits */

export const KNOWN_PROVIDERS = ["ollama", "openai", "anthropic"];

/**
 * EXAMPLE prices in US dollars per million tokens, for the default models only. They are illustrations for the cost
 * estimate, not current rates: check each provider's pricing page and pass your own with --prices <file.json>.
 * @type {Prices}
 */
export const EXAMPLE_PRICES = {
  "gpt-4.1-mini": { inputPerMillion: 0.4, outputPerMillion: 1.6 },
  "claude-haiku-4-5": { inputPerMillion: 1, outputPerMillion: 5 },
};

/** Every agent run is capped: model turns, tool calls and identical repeated calls (step 12). */
export const LIMITS = /** @type {Limits} */ ({ maxTurns: 6, maxToolCalls: 8, maxRepeats: 2 });

/** The gate each provider's run is checked against (step 32), with the first provider as the baseline. */
export const GATE_POLICY = { minPassRate: 0.8, maxRegressions: 0 };

export class UsageError extends Error {}

/**
 * Applies the selection rules. With no names, every configured provider that is not paid runs. A paid provider
 * runs only when it is named. A name that is not a known provider, or one that is not configured, is an error.
 * `judge` is the provider named with --judge, if any: it is named, so a paid one is allowed to judge.
 * @param {{ configured: Provider[]; skipped: Record<string, string>; names?: string[]; judge?: string }} input
 * @returns {{ selected: Provider[]; notes: string[] }}
 */
export function selectProviders({ configured, skipped, names, judge }) {
  /** @type {string[]} */
  const notes = [];
  if (!names) {
    for (const p of configured) {
      if (!p.paid) continue;
      notes.push(p.id === judge ? `${p.id} runs as judge only (named with --judge)` : `${p.id} is configured but paid: it runs only when named, as in --providers ${p.id}`);
    }
    return { selected: configured.filter((p) => !p.paid), notes };
  }
  const unknown = names.filter((n) => !KNOWN_PROVIDERS.includes(n));
  if (unknown.length) throw new UsageError(`unknown provider: ${unknown.join(", ")} (known: ${KNOWN_PROVIDERS.join(", ")})`);
  const selected = [];
  for (const name of [...new Set(names)]) {
    const provider = configured.find((p) => p.id === name);
    if (!provider) throw new UsageError(`${name} is not configured: ${skipped[name] ?? "not set"} (see course/.env.example)`);
    selected.push(provider);
  }
  return { selected, notes };
}

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** True when the provider's base URL points at this machine. @param {Provider} provider */
export const isLocalHost = (provider) => {
  try {
    return LOCAL_HOSTS.has(new URL(provider.baseUrl).hostname);
  } catch {
    return false;
  }
};

/**
 * Checks a prices table read from a file: a plain object whose every entry has finite, non-negative
 * inputPerMillion and outputPerMillion. Returns a copy with no prototype, so a model name such as "toString"
 * can never find an inherited value.
 * @param {unknown} value @param {string} source
 * @returns {Prices}
 */
export function checkPrices(value, source) {
  const fail = (/** @type {string} */ why) => new UsageError(`prices in ${source}: ${why}`);
  if (typeof value !== "object" || value === null || Array.isArray(value) || Object.getPrototypeOf(value) !== Object.prototype) throw fail("expected a JSON object of models");
  /** @type {Prices} */
  const prices = Object.create(null);
  for (const [model, entry] of Object.entries(value)) {
    const ok = (/** @type {unknown} */ n) => typeof n === "number" && Number.isFinite(n) && n >= 0;
    if (typeof entry !== "object" || entry === null || Array.isArray(entry) || !ok(entry.inputPerMillion) || !ok(entry.outputPerMillion))
      throw fail(`"${model}" needs finite, non-negative inputPerMillion and outputPerMillion`);
    prices[model] = { inputPerMillion: entry.inputPerMillion, outputPerMillion: entry.outputPerMillion };
  }
  return prices;
}

/** @param {Provider} provider */
export const hostOf = (provider) => {
  try {
    return new URL(provider.baseUrl).host;
  } catch {
    return "unknown";
  }
};

const tokensOf = (/** @type {string} */ text) => Math.ceil(text.length / 4);

/**
 * Estimates each provider's tokens and cost before anything runs: cases x repeats agent runs, each of three model
 * calls typically and LIMITS.maxTurns at most, plus one judge call per run. Tokens are counted as characters / 4.
 * @param {{ providers: Provider[]; judges: Map<string, Provider | null>; cases: readonly GoldenCase[]; repeats: number; prices: Prices }} input
 */
export function estimateCost({ providers, judges, cases, repeats, prices }) {
  const base = tokensOf(SYSTEM_PROMPT + JSON.stringify(toolDefinitions));
  const outputPerCall = 150;
  const growthPerTurn = 200;
  const runs = cases.length * repeats;
  /** @param {number} calls */
  const agentTokens = (calls) => {
    let input = 0;
    for (const c of cases) for (let turn = 0; turn < calls; turn++) input += base + tokensOf(c.input) + turn * growthPerTurn;
    return { input: input * repeats, output: runs * calls * outputPerCall };
  };
  const judgeInput = cases.reduce((sum, c) => sum + tokensOf(buildJudgePrompt(helpfulness, { question: c.input, answer: "x".repeat(400), reference: expectations[c.id]?.reference })), 0) * repeats;
  /** @type {Map<string, { input: number; output: number; upperInput: number; upperOutput: number }>} */
  const byModel = new Map();
  /** @param {Provider} p @param {{ input: number; output: number }} typical @param {{ input: number; output: number }} upper */
  const add = (p, typical, upper) => {
    const key = `${p.id}\u0000${p.model}`;
    const t = byModel.get(key) ?? { input: 0, output: 0, upperInput: 0, upperOutput: 0 };
    t.input += typical.input;
    t.output += typical.output;
    t.upperInput += upper.input;
    t.upperOutput += upper.output;
    byModel.set(key, t);
  };
  for (const p of providers) {
    add(p, agentTokens(3), agentTokens(LIMITS.maxTurns));
    const judge = judges.get(p.id);
    if (judge) add(judge, { input: judgeInput, output: runs * 100 }, { input: judgeInput * 2, output: runs * 200 });
  }
  const all = [...providers, ...[...judges.values()].filter((j) => j !== null)];
  return [...byModel.entries()].map(([key, t]) => {
    const [id, model] = key.split("\u0000");
    const paid = all.some((p) => p.id === id && p.paid);
    const price = !paid ? { inputPerMillion: 0, outputPerMillion: 0 } : Object.hasOwn(prices, model) ? prices[model] : undefined;
    const cost = (/** @type {number} */ input, /** @type {number} */ output) => (price ? (input * price.inputPerMillion + output * price.outputPerMillion) / 1_000_000 : null);
    return { id, model, paid, priced: price !== undefined, tokens: { input: t.input, output: t.output }, typicalUsd: cost(t.input, t.output), upperUsd: cost(t.upperInput, t.upperOutput) };
  });
}

/**
 * Wraps a provider so a rate-limited call waits and tries again: the provider's retry-after (seconds or an HTTP
 * date) when it sends one, otherwise 2, 4, 8 s, never more than 30 s, up to `retries` times. Then the error stands.
 * @param {Provider} provider
 * @param {{ retries?: number; sleep?: (ms: number) => Promise<void>; now?: () => number }} [options]
 * @returns {Provider}
 */
export function withRetry(provider, options = {}) {
  const retries = options.retries ?? 3;
  const sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  const now = options.now ?? Date.now;
  return {
    ...provider,
    async complete(request) {
      for (let attempt = 0; ; attempt++) {
        try {
          return await provider.complete(request);
        } catch (error) {
          const e = /** @type {any} */ (error);
          if (e?.kind !== "rate_limit" || attempt >= retries) throw error;
          let wait = 2000 * 2 ** attempt;
          if (typeof e.retryAfter === "string") wait = /^\d+$/.test(e.retryAfter) ? Number(e.retryAfter) * 1000 : Date.parse(e.retryAfter) - now();
          await sleep(Math.min(30_000, Math.max(0, Number.isFinite(wait) ? wait : 2000)));
        }
      }
    },
  };
}

/** @param {unknown} error @param {readonly string[]} secrets */
function describeError(error, secrets) {
  const e = /** @type {any} */ (error);
  return { kind: typeof e?.kind === "string" ? e.kind : "error", message: redact(e instanceof Error ? e.message : String(error), secrets) };
}

/**
 * @typedef {object} CaseRun
 * @property {string} caseId
 * @property {number} repeat
 * @property {string[]} tags
 * @property {boolean} pass              Every golden check passed.
 * @property {string[]} failures
 * @property {string} stopReason         The agent loop's stop reason, "error", or "not_run" after the provider stopped.
 * @property {{ pass: boolean; precision: number; recall: number; missing: string[]; unexpected: string[] } | null} toolScore
 * @property {number} toolArgFormatErrors Tool calls whose arguments were not a JSON object.
 * @property {{ score: number; pass: boolean } | { error: string } | null} judge
 * @property {number} judgeFormatErrors  Judge replies that did not parse as a verdict.
 * @property {{ kind: string; message: string } | null} error
 * @property {number} latencyMs
 * @property {string} answer
 */

/**
 * Runs every golden case `repeats` times on each provider. A failed call is recorded on its case and the run goes
 * on; an auth or config error stops that provider, as every later call would fail the same way.
 * @param {object} input
 * @param {Provider[]} input.providers
 * @param {Map<string, Provider | null>} input.judges  Judge per provider id; null skips judging.
 * @param {number} input.repeats
 * @param {readonly GoldenCase[]} [input.cases]
 * @param {readonly string[]} [input.secrets]
 * @param {() => number} [input.now]
 * @param {(ms: number) => Promise<void>} [input.sleep]
 * @param {(line: string) => void} [input.progress]
 */
export async function runCompare(input) {
  const cases = input.cases ?? golden;
  const secrets = input.secrets ?? [];
  const now = input.now ?? Date.now;
  const results = [];
  /** @type {Map<string, { kind: string; message: string }>} Judges stopped by an auth or config error. */
  const judgeStopped = new Map();
  for (const provider of input.providers) {
    const agentProvider = withRetry(provider, { sleep: input.sleep, now });
    const judgeProvider = input.judges.get(provider.id);
    const judge = judgeProvider ? asJudge(withRetry(judgeProvider, { sleep: input.sleep, now }), { maxTokens: 400 }) : null;
    /** @type {CaseRun[]} */
    const runs = [];
    /** @type {Trace[]} */
    const traces = [];
    /** @type {{ kind: string; message: string } | null} */
    let fatal = null;
    for (let repeat = 1; repeat <= input.repeats; repeat++) {
      for (const goldenCase of cases) {
        const expectation = expectations[goldenCase.id];
        /** @type {CaseRun} */
        const run = { caseId: goldenCase.id, repeat, tags: goldenCase.tags, pass: false, failures: [], stopReason: "error", toolScore: null, toolArgFormatErrors: 0, judge: null, judgeFormatErrors: 0, error: null, latencyMs: 0, answer: "" };
        runs.push(run);
        if (fatal) {
          run.stopReason = "not_run";
          run.failures = [`not run: ${provider.id} stopped after a ${fatal.kind} error`];
          continue;
        }
        /** @type {CallRecord[]} */
        const calls = [];
        const model = asModel(agentProvider, { system: SYSTEM_PROMPT, tools: toolDefinitions, maxTokens: 1024, onCall: (r) => calls.push(r) });
        const started = now();
        try {
          const result = await runAgent(model, guardedTools(), goldenCase.input, LIMITS);
          run.stopReason = result.stopReason;
          run.answer = redact(result.answer, secrets).slice(0, 1000);
          const grade = gradeCase(goldenCase, result.answer);
          run.pass = grade.pass;
          run.failures = result.stopReason === "answer" ? grade.failures : [`stopped: ${result.stopReason}`, ...grade.failures];
          if (expectation) run.toolScore = scoreToolCalls(expectation.expected, extractToolCalls(result.messages), expectation.options);
        } catch (error) {
          run.error = describeError(error, secrets);
          run.failures = [`provider error: ${run.error.message}`];
          if (run.error.kind === "auth" || run.error.kind === "config") fatal = run.error;
        }
        run.toolArgFormatErrors = calls.reduce((n, c) => n + c.formatErrors.length, 0);
        const judgeCallsBefore = judge?.calls.length ?? 0;
        const stopped = judgeProvider ? judgeStopped.get(judgeProvider.id) : undefined;
        if (judge && judgeProvider && !stopped && !run.error && run.answer) {
          const prompt = buildJudgePrompt(helpfulness, { question: goldenCase.input, answer: run.answer, reference: expectation?.reference });
          try {
            for (let attempt = 1; attempt <= 2 && run.judge === null; attempt++) {
              const parsed = parseVerdict(await judge(prompt), helpfulness);
              if (parsed.ok) run.judge = { score: parsed.verdict.score, pass: parsed.verdict.pass };
              else run.judgeFormatErrors++;
            }
            if (run.judge === null) run.judge = { error: "verdict did not parse" };
          } catch (error) {
            const described = describeError(error, secrets);
            run.judge = { error: described.message };
            if (described.kind === "auth" || described.kind === "config") judgeStopped.set(judgeProvider.id, described);
          }
        }
        run.latencyMs = Math.max(0, now() - started);
        traces.push(toTrace(`${provider.id}-${goldenCase.id}-${repeat}`, started, run.latencyMs, [...calls, ...(judge?.calls.slice(judgeCallsBefore) ?? [])]));
      }
    }
    results.push({ provider, judge: judgeProvider ?? null, runs, traces, judgeStopped: judgeProvider ? (judgeStopped.get(judgeProvider.id) ?? null) : null });
  }
  return results;
}

/**
 * One case as a step 51 trace. Each generation is named after its provider id, which summariseResults uses to price
 * by provider and model.
 * @param {string} id @param {number} started @param {number} latencyMs @param {CallRecord[]} calls @returns {Trace}
 */
function toTrace(id, started, latencyMs, calls) {
  const at = (/** @type {number} */ ms) => new Date(started + ms).toISOString();
  /** @type {Observation[]} */
  const observations = [{ id: `${id}-run`, parentObservationId: null, type: "SPAN", name: "compare-case", startTime: at(0), endTime: at(latencyMs) }];
  calls.forEach((c, i) => observations.push({ id: `${id}-g${i + 1}`, parentObservationId: `${id}-run`, type: "GENERATION", name: c.provider, startTime: at(0), endTime: at(c.latencyMs), model: c.model, usage: c.usage }));
  return { id, name: "compare-case", observations };
}

const pct = (/** @type {number} */ r) => `${(r * 100).toFixed(1)}%`;

/**
 * The Total cost cell. A free provider's own calls cost nothing, so when a paid judge grades it, the whole total is
 * the judge's spend, shown after the free label.
 * @param {{ paid: boolean; remoteFree: boolean; judge: { id: string; paid: boolean } | null; cost: { totalCostUsd: number; unpricedGenerations: number } }} p
 */
const totalCost = (p) => {
  const n = p.cost.unpricedGenerations;
  if (p.paid) {
    if (!n) return formatUsd(p.cost.totalCostUsd);
    const calls = `${n} unpriced ${n === 1 ? "call" : "calls"}, pass --prices`;
    return p.cost.totalCostUsd > 0 ? `${formatUsd(p.cost.totalCostUsd)} + ${calls}` : `unpriced (${calls})`;
  }
  if (p.judge?.paid) return n ? `${billing(p)} + judge (${p.judge.id}): unpriced, pass --prices` : `${billing(p)} + judge ${formatUsd(p.cost.totalCostUsd)} (${p.judge.id})`;
  return billing(p);
};

/** @param {{ paid: boolean; remoteFree: boolean }} p */
const billing = (p) => (p.paid ? "paid" : p.remoteFree ? "free (remote Ollama host)" : "free (local)");

/**
 * Summarises the runs per provider with the course's own functions.
 * @param {Awaited<ReturnType<typeof runCompare>>} results
 * @param {{ repeats: number; prices: Prices }} options
 */
export function summariseResults(results, options) {
  const strict = (/** @type {CaseRun[]} */ runs) => {
    const ids = [...new Set(runs.map((r) => r.caseId))];
    return ids.map((id) => ({ id, pass: runs.filter((r) => r.caseId === id).every((r) => r.pass), tags: runs.find((r) => r.caseId === id)?.tags ?? [] }));
  };
  const baseline = results.length ? strict(results[0].runs) : [];
  return results.map(({ provider, judge, runs, traces, judgeStopped }) => {
    // Priced by provider and model, so a free provider never zeroes a paid judge that uses the same model name.
    const key = (/** @type {string} */ id, /** @type {string | undefined} */ model) => `${id}/${model}`;
    /** @type {Prices} */
    const prices = Object.create(null);
    for (const p of [provider, judge]) {
      if (!p) continue;
      if (!p.paid) prices[key(p.id, p.model)] = { inputPerMillion: 0, outputPerMillion: 0 };
      else if (Object.hasOwn(options.prices, p.model)) prices[key(p.id, p.model)] = options.prices[p.model];
    }
    /** @type {Trace[]} */
    const pricedTraces = traces.map((t) => ({ ...t, observations: t.observations.map((o) => (o.type === "GENERATION" ? { ...o, model: key(o.name, o.model) } : o)) }));
    const summary = summarise(runs.map((r) => ({ id: `${r.caseId}#${r.repeat}`, pass: r.pass, tags: r.tags })));
    const perRepeat = Array.from({ length: options.repeats }, (_, i) => runs.filter((r) => r.repeat === i + 1 && r.pass).length);
    const caseCount = new Set(runs.map((r) => r.caseId)).size;
    const perCase = Object.fromEntries([...new Set(runs.map((r) => r.caseId))].map((id) => [id, runs.filter((r) => r.caseId === id && r.pass).length]));
    const scored = runs.filter((r) => r.toolScore);
    const verdicts = runs.flatMap((r) => (r.judge && "score" in r.judge ? [{ judge: r.judge, run: r }] : []));
    const human = verdicts.map((v) => (v.run.pass ? "pass" : "fail"));
    const judged = verdicts.map((v) => (v.judge.pass ? "pass" : "fail"));
    const agg = aggregate(pricedTraces, prices);
    const unpricedPaid = pricedTraces.flatMap((t) => t.observations).filter((o) => o.type === "GENERATION" && generationCost(o, prices) === undefined).length;
    const comparison = compareRuns(baseline, strict(runs));
    /** @type {Record<string, number>} */
    const errorKinds = {};
    for (const r of runs) if (r.error) errorKinds[r.error.kind] = (errorKinds[r.error.kind] ?? 0) + 1;
    return {
      id: provider.id,
      model: provider.model,
      host: hostOf(provider),
      paid: provider.paid,
      remoteFree: !provider.paid && !isLocalHost(provider),
      judge: judge ? { id: judge.id, model: judge.model, self: judge.id === provider.id, paid: judge.paid } : null,
      summary,
      cases: caseCount,
      perRepeat,
      spread: { min: Math.min(...perRepeat) / (caseCount || 1), max: Math.max(...perRepeat) / (caseCount || 1) },
      perCase,
      toolCalls: {
        scored: scored.length,
        accuracy: scored.length ? scored.filter((r) => r.toolScore?.pass).length / scored.length : 0,
        precision: scored.length ? scored.reduce((s, r) => s + (r.toolScore?.precision ?? 0), 0) / scored.length : 0,
        recall: scored.length ? scored.reduce((s, r) => s + (r.toolScore?.recall ?? 0), 0) / scored.length : 0,
      },
      judgeScores: {
        scored: verdicts.length,
        meanScore: verdicts.length ? verdicts.reduce((s, v) => s + v.judge.score, 0) / verdicts.length : null,
        passRate: verdicts.length ? verdicts.filter((v) => v.judge.pass).length / verdicts.length : null,
        agreementWithChecks: verdicts.length ? percentAgreement(human, judged) : null,
        kappaWithChecks: verdicts.length ? cohensKappa(human, judged) : null,
        failed: runs.filter((r) => r.judge && "error" in r.judge).length,
        stopped: judgeStopped,
      },
      formatErrors: { toolArguments: runs.reduce((n, r) => n + r.toolArgFormatErrors, 0), judgeVerdicts: runs.reduce((n, r) => n + r.judgeFormatErrors, 0) },
      errors: errorKinds,
      notRun: runs.filter((r) => r.stopReason === "not_run").length,
      cost: { totalCostUsd: agg.totalCostUsd, costPerTrace: agg.costPerTrace, unpricedGenerations: unpricedPaid, tokens: agg.tokens },
      latencyMs: agg.latencyMs,
      gate: gate(summary, comparison, GATE_POLICY),
      comparison,
      failures: runs.filter((r) => !r.pass).map((r) => ({ id: `${r.caseId} #${r.repeat}`, reasons: r.failures })),
      runs,
    };
  });
}

/** @typedef {ReturnType<typeof summariseResults>[number]} ProviderSummary */

/**
 * Renders the side-by-side Markdown report: where it ran, one column per provider, passes per case, then each
 * provider's own step 52 report.
 * @param {{ date: string; where: { environment: string; node: string; platform: string }; repeats: number; providers: ProviderSummary[]; examplePrices: boolean }} input
 */
export function renderCompareReport(input) {
  const ps = input.providers;
  const head = (/** @type {string} */ first) => `| ${first} | ${ps.map((p) => escapeCell(`${p.id} (${p.model})`)).join(" | ")} |`;
  const row = (/** @type {string} */ label, /** @type {(p: ProviderSummary) => string} */ cell) => `| ${label} | ${ps.map((p) => escapeCell(cell(p))).join(" | ")} |`;
  const lines = [
    "# Compare report: Harbour Analytics triage",
    "",
    `Date: ${input.date}`,
    "",
    `Ran on: ${input.where.environment}, Node ${input.where.node}, ${input.where.platform}. Each case ran ${input.repeats} ${input.repeats === 1 ? "time" : "times"} at temperature 0.`,
    "",
    "| Provider | Model | Host | Billing | Judge |",
    "|---|---|---|---|---|",
    ...ps.map((p) => `| ${p.id} | ${escapeCell(p.model)} | ${escapeCell(p.host)} | ${billing(p)} | ${p.judge ? escapeCell(`${p.judge.id} (${p.judge.model})${p.judge.self ? ", self-judged" : ""}`) : "none"} |`),
    "",
    "## Side by side",
    "",
    head("Metric"),
    `|---|${ps.map(() => "---|").join("")}`,
    row("Pass rate, all runs", (p) => `${p.summary.passed} / ${p.summary.total} (${pct(p.summary.passRate)})`),
    row("Passes per repeat", (p) => p.perRepeat.map((n) => `${n}/${p.cases}`).join(", ")),
    row("Spread (worst to best repeat)", (p) => `${pct(p.spread.min)} to ${pct(p.spread.max)}`),
    row("Tool-call accuracy", (p) => `${pct(p.toolCalls.accuracy)} (precision ${p.toolCalls.precision.toFixed(2)}, recall ${p.toolCalls.recall.toFixed(2)})`),
    row("Judge mean score / pass rate", (p) => `${p.judgeScores.meanScore === null ? "not judged" : `${p.judgeScores.meanScore.toFixed(2)} / ${pct(p.judgeScores.passRate ?? 0)}`}${p.judgeScores.stopped ? `; judge stopped (${p.judgeScores.stopped.kind} error)` : ""}`),
    row("Judge agreement with checks", (p) => (p.judgeScores.agreementWithChecks === null ? "n/a" : `${pct(p.judgeScores.agreementWithChecks)} (kappa ${(p.judgeScores.kappaWithChecks ?? 0).toFixed(2)})`)),
    row("Format errors: tool arguments / judge verdicts", (p) => `${p.formatErrors.toolArguments} / ${p.formatErrors.judgeVerdicts}`),
    row("Provider errors", (p) => `${Object.keys(p.errors).length ? Object.entries(p.errors).map(([k, n]) => `${k} ${n}`).join(", ") : "0"}${p.notRun ? `; ${p.notRun} runs not run` : ""}`),
    row("Total cost", totalCost),
    row("Tokens in / out", (p) => `${p.cost.tokens.input} / ${p.cost.tokens.output}`),
    row("Latency per case p50 / p95", (p) => `${formatDuration(p.latencyMs.p50)} / ${formatDuration(p.latencyMs.p95)}`),
    row(`Gate (pass rate >= ${GATE_POLICY.minPassRate}, no regressions vs ${ps[0]?.id ?? "-"})`, (p) => p.gate.decision.toUpperCase()),
    "",
    "Format errors are counted apart from wrong answers: a format error is a reply the code could not read, not a wrong decision.",
  ];
  if (input.examplePrices) lines.push("", "> Costs use example prices, not current rates. Check each provider's pricing page.");
  lines.push("", "## Passes per case", "", head("Case"), `|---|${ps.map(() => "---|").join("")}`);
  for (const id of Object.keys(ps[0]?.perCase ?? {})) lines.push(row(escapeCell(id), (p) => `${p.perCase[id] ?? 0}/${input.repeats}`));
  for (const p of ps) {
    const own = renderReport({
      run: `${p.id} (${p.model})`,
      date: input.date,
      summary: p.summary,
      gate: p.gate,
      failures: p.failures,
      cost: p.cost,
      latencyMs: p.latencyMs,
    });
    lines.push("", own.replace(/^(#+) /gm, "#$1 ").trimEnd());
  }
  return lines.join("\n") + "\n";
}
