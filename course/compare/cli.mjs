// @ts-check
// `npm run compare`: runs the course's agent, golden checks, tool-call scoring and judge against real models and
// writes one side-by-side report. The npm script runs Node with --experimental-strip-types, so this file can import
// the course's TypeScript solutions directly (built into Node from 22.18; behind that flag from 22.6).
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { pathToFileURL } from "node:url";
import { parseArgs, parseEnv } from "node:util";
import { DEFAULT_MODELS, providersFromEnv, redact } from "../providers/index.mjs";
import { golden } from "./harbour.mjs";
import { checkPrices, EXAMPLE_PRICES, estimateCost, hostOf, isLocalHost, KNOWN_PROVIDERS, LIMITS, renderCompareReport, runCompare, selectProviders, summariseResults, UsageError } from "./run.mjs";

/** @typedef {import("../providers/index.mjs").Provider} Provider */

export const EXIT = { ok: 0, failed: 1, usage: 2, needsConfirmation: 3 };

export const HELP = `Usage: npm run compare -- [options]

Runs the Harbour Analytics golden set (agent, checks, tool-call scoring, LLM judge) against real models and writes
a Markdown and JSON report to compare-results/ (git ignores it). The graded course never runs this.

Options:
  --providers <ids>   Comma-separated: ${KNOWN_PROVIDERS.join(", ")}. Without it, only free local providers run
                      (Ollama, when OLLAMA_BASE_URL is set and the server answers). A paid provider runs only when named.
  --repeats <n>       Runs per case, 1 to 10 (default 3). The report shows every repeat, not only the mean.
  --judge <id>        One provider judges every answer. Default: each provider judges its own answers.
  --no-judge          Skip the judge.
  --yes               Confirm the estimated cost of paid providers without a prompt.
  --prices <file>     JSON prices in US dollars per million tokens: {"<model>": {"inputPerMillion": 0.4, "outputPerMillion": 1.6}}.
                      The built-in prices are examples, not current rates.
  --env-file <file>   Read variables from a file such as .env (Node's own parser; variables already set win).
  --out <dir>         Output folder (default compare-results).
  -h, --help          Show this help.

Exit codes: 0 done (or nothing configured), 1 a provider failed every case, 2 usage or configuration error,
3 paid run not confirmed.`;

/** @param {Record<string, string | undefined>} env */
const configureHelp = (env) => `No model is ready to run.

Free and local: install Ollama, pull a model (ollama pull ${DEFAULT_MODELS.ollama}), then set
  OLLAMA_BASE_URL=http://localhost:11434
npm run local-model checks for Ollama, starts it and pulls a small model (see docs/local-model.md).

Paid (run only when named, after a cost estimate): set OPENAI_API_KEY or ANTHROPIC_API_KEY, then
  npm run compare -- --providers openai,anthropic

Copy .env.example to .env (git ignores it), fill in what you use, and pass it with --env-file .env,
or set the variables in your shell${env.CODESPACES === "true" ? " or as Codespaces secrets" : ""}.`;

/**
 * The values of variables named like secrets (OPENAI_API_KEY, GITHUB_TOKEN, DB_PASSWORD), for redaction. Short
 * values, true/false and numbers are left out: they are not secrets, and replacing them would mangle the output.
 * @param {Record<string, string | undefined>} env
 */
export const secretsIn = (env) =>
  Object.entries(env)
    .filter(([name]) => /(^|_)(API_?KEY|KEY|TOKEN|SECRET|PASSWORD)$/i.test(name))
    .map(([, value]) => (value ?? "").trim())
    .filter((value) => value.length >= 8 && !/^(true|false)$/i.test(value) && !Number.isFinite(Number(value)));

/**
 * Serialises a value as JSON with every secret replaced inside its strings, so the JSON stays valid.
 * @param {unknown} value @param {readonly string[]} secrets
 */
export const redactedJson = (value, secrets) => JSON.stringify(value, (_key, v) => (typeof v === "string" ? redact(v, secrets) : v), 2);

/**
 * Checks that a local OpenAI-compatible server answers GET {baseUrl}/models within two seconds.
 * @param {Provider} provider @param {typeof fetch} fetchImpl
 */
export async function isReachable(provider, fetchImpl) {
  try {
    const response = await fetchImpl(`${provider.baseUrl}/models`, { signal: AbortSignal.timeout(2000), redirect: "error" });
    await response.body?.cancel().catch(() => {});
    return response.ok;
  } catch {
    return false;
  }
}

/**
 * @typedef {object} Io
 * @property {Record<string, string | undefined>} env
 * @property {(text: string) => void} out
 * @property {(text: string) => void} err
 * @property {typeof fetch} [fetch]               Used by the providers and the Ollama check.
 * @property {(question: string) => Promise<boolean>} [confirm]  Asked before a paid run when there is no --yes.
 * @property {(dir: string, files: Record<string, string>) => void} [write]
 * @property {() => Date} [clock]
 * @property {(ms: number) => Promise<void>} [sleep]
 * @property {string} [cwd]
 */

/**
 * Runs the command and returns its exit code.
 * @param {string[]} argv @param {Io} io
 */
export async function main(argv, io) {
  /** @type {Record<string, string | undefined>} */
  let env = io.env;
  const secrets = () => secretsIn(env);
  const out = (/** @type {string} */ text) => io.out(redact(text, secrets()));
  const err = (/** @type {string} */ text) => io.err(redact(text, secrets()));
  try {
    const { values } = parseArgs({
      args: argv,
      strict: true,
      allowPositionals: false,
      options: {
        providers: { type: "string" },
        repeats: { type: "string", default: "3" },
        judge: { type: "string" },
        "no-judge": { type: "boolean", default: false },
        yes: { type: "boolean", default: false },
        prices: { type: "string" },
        "env-file": { type: "string" },
        out: { type: "string", default: "compare-results" },
        help: { type: "boolean", short: "h", default: false },
      },
    });
    if (values.help) {
      out(HELP);
      return EXIT.ok;
    }
    const cwd = io.cwd ?? process.cwd();
    if (values["env-file"]) {
      let text;
      try {
        text = readFileSync(resolve(cwd, values["env-file"]), "utf8");
      } catch {
        throw new UsageError(`cannot read the env file ${values["env-file"]}`);
      }
      env = { ...parseEnv(text), ...env };
    }
    const repeats = Number(values.repeats);
    if (!Number.isInteger(repeats) || repeats < 1 || repeats > 10) throw new UsageError("--repeats must be a whole number from 1 to 10");
    const names = values.providers?.split(",").map((s) => s.trim()).filter(Boolean);
    if (values.providers !== undefined && !names?.length) throw new UsageError("--providers needs at least one id");
    if (values.judge && values["no-judge"]) throw new UsageError("use --judge or --no-judge, not both");
    if (values.judge && !KNOWN_PROVIDERS.includes(values.judge)) throw new UsageError(`unknown judge provider: ${values.judge} (known: ${KNOWN_PROVIDERS.join(", ")})`);
    let prices = EXAMPLE_PRICES;
    if (values.prices) {
      let parsed;
      try {
        parsed = JSON.parse(readFileSync(resolve(cwd, values.prices), "utf8"));
      } catch {
        throw new UsageError(`cannot read prices from ${values.prices} (expected JSON)`);
      }
      prices = checkPrices(parsed, values.prices);
    }

    /** @type {Record<string, string>} */
    const skipped = {};
    const configured = providersFromEnv(env, { fetch: io.fetch, onSkip: (id, reason) => (skipped[id] = reason) });
    const { selected: chosen, notes } = selectProviders({ configured, skipped, names, judge: values["no-judge"] ? undefined : values.judge });
    const fetchImpl = io.fetch ?? globalThis.fetch;
    /** @type {Provider[]} */
    const selected = [];
    for (const provider of chosen) {
      if (!provider.paid && !(await isReachable(provider, fetchImpl))) {
        const message = `${provider.id} is not reachable at ${hostOf(provider)}: start it (ollama serve) or check OLLAMA_BASE_URL`;
        if (names) throw new UsageError(message);
        notes.push(message);
      } else {
        if (!provider.paid && !isLocalHost(provider)) notes.push(`${provider.id} uses a remote Ollama host (${hostOf(provider)}); it is still treated as free`);
        selected.push(provider);
      }
    }
    for (const note of notes) err(`note: ${note}`);
    if (selected.length === 0) {
      out(configureHelp(env));
      return EXIT.ok;
    }

    /** @type {Map<string, Provider | null>} */
    const judges = new Map();
    let judgeProvider = null;
    if (values.judge) {
      judgeProvider = configured.find((p) => p.id === values.judge);
      if (!judgeProvider) throw new UsageError(`judge ${values.judge} is not configured: ${skipped[values.judge] ?? "not set"} (see course/.env.example)`);
    }
    for (const p of selected) judges.set(p.id, values["no-judge"] ? null : (judgeProvider ?? p));

    const billed = [...selected, ...[...judges.values()]].some((p) => p?.paid);
    const estimate = estimateCost({ providers: selected, judges, cases: golden, repeats, prices });
    if (billed) {
      out(`Estimated cost before anything runs (${golden.length} cases x ${repeats} repeats; tokens counted as characters / 4):`);
      for (const e of estimate) {
        const cost = !e.paid ? "free" : e.priced ? `about $${(e.typicalUsd ?? 0).toFixed(4)}, high estimate $${(e.upperUsd ?? 0).toFixed(4)} (not a cap)` : "no price for this model: pass --prices <file>";
        out(`  ${e.id} (${e.model}): ~${e.tokens.input} input + ~${e.tokens.output} output tokens, ${cost}`);
      }
      out(values.prices ? `  Prices from ${values.prices}.` : "  These use EXAMPLE prices, not current rates: check each provider's pricing page.");
      if (!values.yes) {
        const confirmed = io.confirm ? await io.confirm("Run the paid providers now? [y/N] ") : false;
        if (!confirmed) {
          out("Not run. Re-run with --yes to confirm the cost.");
          return EXIT.needsConfirmation;
        }
      }
    }

    const clock = io.clock ?? (() => new Date());
    const started = clock();
    out(`Running ${golden.length} cases x ${repeats} repeats on ${selected.map((p) => `${p.id} (${p.model})`).join(", ")}...`);
    const results = await runCompare({ providers: selected, judges, repeats, secrets: secrets(), sleep: io.sleep, now: () => clock().getTime() });
    const providers = summariseResults(results, { repeats, prices });
    const where = {
      environment: env.CODESPACES === "true" ? "GitHub Codespaces" : "local machine",
      node: process.version,
      platform: `${process.platform}-${process.arch}`,
    };
    const date = started.toISOString();
    const markdown = renderCompareReport({ date, where, repeats, providers, examplePrices: !values.prices && providers.some((p) => p.paid) });
    const json = redactedJson({ date, where, repeats, limits: LIMITS, pricesSource: values.prices ? "file" : "example", providers }, secrets());
    const dir = resolve(cwd, values.out);
    const stamp = date.replace(/[-:]/g, "").replace(/\..*$/, "").replace("T", "-");
    const files = { [`compare-${stamp}.md`]: redact(markdown, secrets()), [`compare-${stamp}.json`]: json + "\n" };
    (io.write ?? writeFiles)(dir, files);

    for (const p of providers) {
      out(
        `${p.id} (${p.model}): ${p.summary.passed}/${p.summary.total} passed, per repeat ${p.perRepeat.map((n) => `${n}/${p.cases}`).join(", ")}; ` +
          `tool calls ${(p.toolCalls.accuracy * 100).toFixed(0)}%; format errors ${p.formatErrors.toolArguments + p.formatErrors.judgeVerdicts}; ` +
          `errors ${Object.values(p.errors).reduce((a, b) => a + b, 0)}`,
      );
    }
    out(`Report: ${Object.keys(files).map((f) => `${values.out}/${f}`).join(", ")}`);
    const allFailed = providers.some((p) => p.runs.every((r) => r.error || r.stopReason === "not_run"));
    return allFailed ? EXIT.failed : EXIT.ok;
  } catch (error) {
    const e = /** @type {any} */ (error);
    if (error instanceof UsageError || e?.name === "ProviderConfigError" || e?.code?.startsWith?.("ERR_PARSE_ARGS")) {
      err(`compare: ${e.message}`);
      return EXIT.usage;
    }
    err(`compare: ${e instanceof Error ? e.message : String(error)}`);
    return EXIT.failed;
  }
}

/** @param {string} dir @param {Record<string, string>} files */
function writeFiles(dir, files) {
  mkdirSync(dir, { recursive: true });
  for (const [name, text] of Object.entries(files)) writeFileSync(resolve(dir, name), text, { mode: 0o600 });
}

/** @param {string} question */
async function askTty(question) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return /^y(es)?$/i.test((await rl.question(question)).trim());
  } finally {
    rl.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const interactive = Boolean(process.stdin.isTTY && process.stdout.isTTY);
  process.exitCode = await main(process.argv.slice(2), {
    env: process.env,
    out: (text) => console.log(text),
    err: (text) => console.error(text),
    confirm: interactive ? askTty : undefined,
  });
}
