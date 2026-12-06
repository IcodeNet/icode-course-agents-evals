# Real models (optional)

The graded course never needs a real model. Every step's tests, `npm test` and CI run on scripted fakes, offline and free, and they stay that way. This guide is an optional extension for after the course: run the course's reference Harbour Analytics agent, golden checks, tool-call scoring and LLM judge (the solution code of steps 1.1 to 5.3, not your own files) against real models, and compare them side by side with `npm run compare`.

Three providers are supported:

| Provider | Id | Cost | What it needs |
|---|---|---|---|
| Ollama | `ollama` | Free, runs on your machine | `OLLAMA_BASE_URL` (and optionally `OLLAMA_MODEL`) |
| OpenAI | `openai` | Paid per token | `OPENAI_API_KEY` (and optionally `OPENAI_MODEL`) |
| Anthropic | `anthropic` | Paid per token | `ANTHROPIC_API_KEY` (and optionally `ANTHROPIC_MODEL`) |

A provider with no key or endpoint is skipped. All commands below run from `course/`.

## Set up

### Ollama (free, local)

Run `npm run local-model`: it checks that Ollama is installed, starts the server and pulls a small model (`qwen2.5:1.5b` by default). [docs/local-model.md](local-model.md) explains each step, its exit codes and its limits in a codespace. Then set the two variables it prints:

```sh
export OLLAMA_BASE_URL=http://localhost:11434/v1
export OLLAMA_MODEL=qwen2.5:1.5b
```

The server root (`http://localhost:11434`) works too. Plain http is accepted only for `localhost`, `127.0.0.1` and `[::1]`; a remote Ollama server needs https. `npm run compare` still treats a remote Ollama server as free: it prints a note when it uses one, and the report labels it `free (remote Ollama host)`. Whoever runs that host may be paying for it.

### OpenAI and Anthropic (paid)

Create an API key in the provider's console, then give it to the course in one of two ways:

- **A `.env` file.** Copy `course/.env.example` to `course/.env` (git ignores `.env`), fill in only the providers you use, and pass it with `--env-file .env`. Variables already set in your shell take precedence over the file, even when set to an empty value.
- **Codespaces secrets.** In a codespace, add `OPENAI_API_KEY` or `ANTHROPIC_API_KEY` as secrets in your GitHub account under **Settings → Codespaces → Secrets**, with access to this repository only. A codespace receives them as environment variables when it starts, so restart a running codespace after adding one.

Never commit a key, paste one into an issue or put one in a file that git tracks. The course never prints a key on purpose: a failed call reports its kind and HTTP status, not the provider's response body. As a second guard, `npm run compare` replaces the value of every variable whose name is, or ends in, `_KEY`, `_APIKEY`, `_API_KEY`, `_TOKEN`, `_SECRET` or `_PASSWORD` (such as `OPENAI_API_KEY`) in its console output and reports, when the value is at least 8 characters and is not a number or `true`/`false`.

`course/.env.example` lists every variable: `OPENAI_BASE_URL` points the OpenAI adapter at another OpenAI-compatible host (https only), `ANTHROPIC_BASE_URL` overrides the Anthropic endpoint, and `PROVIDER_TIMEOUT_MS` sets the request timeout (default 60000).

## Run `npm run compare`

```sh
npm run compare                                                       # free local providers only
npm run compare -- --env-file .env --providers ollama,openai,anthropic # name paid providers to include them
npm run compare -- --help                                             # every option
```

**Which providers run.** Without `--providers`, only free local providers run: Ollama, when `OLLAMA_BASE_URL` is set and the server answers within two seconds. A paid provider runs only when you name it. A named provider that is not configured, or a named Ollama that does not answer, is an error. With nothing configured, the command prints how to set a provider up and exits 0.

**What it costs.** Before anything runs, when any selected provider or judge is paid, it prints an estimate per provider: the golden cases times the repeats, about three model calls per case and at most six, plus one judge call per answer, with tokens counted as characters divided by four. Each line reads `about $<typical>, high estimate $<high> (not a cap)`: the typical cost, and a high estimate for every case using all six turns and two judge attempts. The high estimate is not a hard cap: each call may return up to 1,024 output tokens (the judge 400), more than the estimate assumes. The built-in prices are examples for the default models only, not current rates:

| Model | Input, US$ per million tokens | Output, US$ per million tokens |
|---|---|---|
| `gpt-4.1-mini` | 0.40 | 1.60 |
| `claude-haiku-4-5` | 1.00 | 5.00 |

Check each provider's pricing page and pass your own prices with `--prices <file>`, a JSON file such as `{"gpt-4.1-mini": {"inputPerMillion": 0.4, "outputPerMillion": 1.6}}`. The file must hold one JSON object, and each model in it needs `inputPerMillion` and `outputPerMillion` as finite, non-negative numbers; anything else is a usage error (exit 2). The file takes the place of the built-in prices, so list every paid model you run. A model with no price shows "no price for this model" in the estimate and "some calls unpriced" in the report. In a terminal, the command then asks `Run the paid providers now? [y/N]`; anywhere else, or to skip the question, pass `--yes`. Without a yes it runs nothing and exits 3.

| Option | Meaning |
|---|---|
| `--providers <ids>` | Comma-separated: `ollama`, `openai`, `anthropic` |
| `--repeats <n>` | Runs per case, 1 to 10 (default 3) |
| `--judge <id>` | One configured provider judges every answer; by default each provider judges its own answers. Naming a paid provider here lets it judge without running the cases (the command notes `<id> runs as judge only (named with --judge)`), and its calls are included in the cost estimate and the confirmation. A judge named here is not checked for reachability first: if it does not answer, each case records a judge network error |
| `--no-judge` | Skip the judge (not together with `--judge`) |
| `--yes` | Confirm the estimated cost without a prompt |
| `--prices <file>` | Prices in US dollars per million tokens, as above |
| `--env-file <file>` | Read variables from a file such as `.env` |
| `--out <dir>` | Output folder (default `compare-results`, which git ignores) |

| Exit code | Meaning |
|---|---|
| 0 | Done, or nothing is configured (the help for setting a provider up is printed) |
| 1 | Every case of at least one provider ended in a provider error (wrong answers alone do not count), or the run stopped on an unexpected error |
| 2 | Usage or configuration error, such as an unknown or unconfigured provider, or a bad option |
| 3 | A paid run was not confirmed |

Every case runs at temperature 0, with the agent capped at six model turns, eight tool calls and two identical repeated calls. A rate-limited call, the judge's included, waits (at most 30 seconds each time) and tries again up to three times. An authentication or configuration error stops that provider, and its remaining cases are reported as not run. The same error from the judge stops judging for the rest of the run: the answers are still graded by the golden checks, and the report shows `judge stopped (auth error)` (or `config error`).

## Read the report

Each run writes `compare-results/compare-<date>-<time>.md` and a `.json` file with the same data. The console prints one summary line per provider and the report's path.

- **Where it ran.** The environment (local machine or GitHub Codespaces), Node version, platform, and how many times each case ran. The first table names each provider's model, host, billing (`paid`, `free (local)` or `free (remote Ollama host)`) and judge; a provider that judges its own answers is labelled **self-judged**, so read its judge scores with that in mind.
- **Pass rate per repeat and spread.** The pass rate over all runs, the passes in each repeat, and the spread from the worst repeat to the best. A wide spread means the model is not consistent even at temperature 0. The per-case table shows how many repeats of each case passed; in the regression comparison behind the gate, a case counts as passing only when every repeat passed.
- **Tool-call accuracy.** The share of runs whose tool calls matched what the case expects (step 3.2's scoring), with mean precision and recall.
- **Judge.** The mean score and pass rate, and how often the judge agrees with the golden checks (percent agreement and Cohen's kappa, as in step 4.2). `not judged` means no verdict was recorded, for example with `--no-judge`; `judge stopped (... error)` means an authentication or configuration error ended judging part-way.
- **Format errors.** Counted apart from wrong answers: tool calls whose arguments were not a JSON object, and judge replies that did not parse as a verdict. A format error is a reply the code could not read, not a wrong decision.
- **Provider errors.** Failed calls by kind, such as `auth`, `rate_limit`, `server`, `http` (a rejected request), `timeout` or `network`, and any runs not run.
- **Cost and latency.** Total cost from the token counts the provider returned, tokens in and out, and latency per case at p50 and p95. For a free provider the cost row shows its billing label instead of an amount. The row includes the judge's calls for a paid provider. When a paid judge grades a free provider, the row shows the free label followed by the judge's spend, for example `free (local) + judge $0.0123 (openai)`; that amount equals `cost.totalCostUsd` in the JSON report, rounded. Calls are priced by provider and model, so a free provider never makes a paid judge with the same model name free. A paid model with no price in the table is shown as unpriced, never as a dollar amount: `free (local) + judge (openai): unpriced, pass --prices` for a judge, `unpriced (9 unpriced calls, pass --prices)` for a paid provider, or `$0.0123 + 3 unpriced calls, pass --prices` when only some calls are priced. Pass your prices with `--prices <file>`.
- **Gate.** Step 3.3's gate: pass rate at least 0.8 and no regressions against the first provider listed.

Below the side-by-side tables, the report has passes per case and each provider's own step 5.3 report with its failing cases and reasons.

## Limits and caveats

- **Results vary between runs.** Temperature 0 reduces variation but does not remove it, and a provider can change a model behind the same name. Compare repeats, not single runs, and rerun before drawing a conclusion.
- **Small local models are weak at tool calls.** A 1–3 billion parameter model often produces malformed tool calls or skips a tool; the report counts these as format errors and failed cases. Larger models are more reliable and slower on a CPU.
- **Error messages hide the provider's reason on purpose.** Response bodies are never shown, so no key or prompt can leak through an error. `request rejected (HTTP 400)` usually means the model does not accept a setting the adapter sends (every request sets a temperature and a maximum output length), or that the model name is wrong. `authentication failed` means the key is missing, wrong or has no access to that model.
- **Default model names may need updating.** `gpt-4.1-mini`, `claude-haiku-4-5` and `qwen2.5:1.5b` are defaults, not recommendations, and providers retire models. Set `OPENAI_MODEL`, `ANTHROPIC_MODEL` or `OLLAMA_MODEL` to a model your account offers.
- **Anthropic needs a non-empty message.** The Messages API rejects a request whose user message is empty. The compare run always sends text; if you call the adapters yourself, do the same.
- **The estimate is an estimate.** It counts characters, not the provider's tokens, and assumes typical run lengths. The high estimate assumes all six turns and two judge attempts per answer, but not the longest possible replies, so the actual cost can exceed it. The report's cost comes from the token counts the provider returned.
