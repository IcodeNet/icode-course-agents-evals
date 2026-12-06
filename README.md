# AI Agents and Evals

A free, hands-on iCode Academy course that runs in [Icode Workshop](https://github.com/IcodeNet/Icode-workshop). You build a small support-triage agent for Harbour Analytics, a fictional analytics company, and then the eval suite that tells you whether it works: tool use, a tiny MCP server, golden datasets, an LLM judge you calibrate against human labels, and traces rolled up into a cost, latency and quality report.

Every step teaches a concept, checks understanding with explained questions, then proves it hands-on: you make a failing starter pass its Vitest tests. Everything runs offline on your own machine. The models are scripted fakes, so there is no API key, account or bill.

**Who it is for:** developers who write TypeScript (or can read it) and want to build and measure agents with engineering discipline. No machine-learning background is needed.

## What you learn

| Module | Steps | What you build |
|---|---|---|
| 0 · Welcome | 0.1–0.2 | The Harbour Analytics ticket model and a keyword baseline the agent has to beat |
| 1 · Agents and tool use | 1.1–1.4 | An agent loop over a scripted model, tool schemas with argument validation, and stopping conditions |
| 2 · MCP | 2.1–2.4 | A tiny MCP-style tool server that speaks JSON-RPC, tested in-process, and a client that lets the agent use it |
| 3 · Eval datasets and metrics | 3.1–3.4 | A golden set with exact, contains and regex checks, tool-call correctness, pass rates and a regression gate |
| 4 · LLM-as-judge | 4.1–4.4 | A rubric and judge prompt, calibration with Cohen's kappa, and checks for position and verbosity bias |
| 5 · Tracing and dashboards | 5.1–5.4 | A trace tree from an exported trace file, cost and latency roll-ups, and a Markdown eval report |

The course is TypeScript on Node.js 22 with Vitest. Each module ends with a recap: what each step solved, what changes in production, and further reading.

| Path | What it is |
|---|---|
| [`course/`](course/) | The course: `course.json`, the steps in `exercises/`, and the runner scripts in `icode/` with the engine pinned in `icode/engine.json` |
| [`docs/authoring.md`](docs/authoring.md) | How to add or change a step |
| [`docs/real-models.md`](docs/real-models.md) | Optional: running the agent, evals and judge against real models (Ollama, OpenAI, Anthropic) and comparing them; the graded course never needs it |
| [`docs/learner-review-rubric.md`](docs/learner-review-rubric.md) | The review the course passes before it is listed |
| [`AGENTS.md`](AGENTS.md) | Rules for AI agents working on the course |
| [`.github/workflows/`](.github/workflows/) | CI (`verify` and `course`) and link health |
| [`scripts/`](scripts/) | The link checker, its tests, allowlist and expected titles |
| [`.devcontainer/`](.devcontainer/) | A GitHub Codespaces set-up that installs and starts the workshop |

## Learner quick start

Runs on your own machine, or in a GitHub codespace.

**Prerequisites:** Node.js 22.13 or later, with npm, and Git.

```sh
cd course
npm run setup   # installs the pinned Icode engine and the course dependencies
npm start       # opens the workshop at http://127.0.0.1:5173
```

Pick a lesson, edit **Your code**, then **Run tests**. Your work and progress are saved in `course/.workshop/` (git-ignored); **Reset your code to the starter** restores the starter and keeps a backup.

To update, run `git pull && npm start` in `course/`. Every course command except `npm run setup` checks the engine checkout in `course/.icode/engine` against the pin in `course/icode/engine.json`, and moves it there first when they differ. Local changes in the engine checkout are never discarded. `ICODE_SKIP_ENGINE_CHECK=1` runs the engine as it is, with a warning, and `ICODE_ENGINE_DIR=/path/to/Icode-workshop` uses a local engine checkout instead.

### Run it in the cloud (GitHub Codespaces)

[![Open in GitHub Codespaces](https://github.com/codespaces/badge.svg)](https://codespaces.new/IcodeNet/icode-course-agents-evals)

The dev container comes with Node.js 22 and Git. When the codespace is created it runs `cd course && npm run setup`; each time a client attaches, the workshop starts in a terminal of its own and opens in a browser tab (port 5173, labelled **Workshop**). If it doesn't start, run `cd course && npm start`. Keep the forwarded ports private, the default. If a lesson app or diagram stays blank, open the **Workshop sandbox** port (4318) once from the **Ports** panel, then reload the workshop.

A codespace runs under your own GitHub account and uses its monthly allowance ([how Codespaces use is measured](https://docs.github.com/en/billing/concepts/product-billing/github-codespaces)). Stop it when you take a break and delete it when you finish, after pushing your work: your progress in `course/.workshop/` lives in the codespace, not in git.

## Course commands

From `course/`:

| Command | What it does |
|---|---|
| `npm run setup` | Clones the pinned engine into `.icode/engine`, installs it and the course dependencies |
| `npm run doctor` | Checks Node.js, npm and the course dependencies |
| `npm start` | Starts the workshop UI (5173) and its API (4317) |
| `npm run typecheck` | Typechecks every starter and solution |
| `npm run validate` | Checks the course structure, manifests and check questions |
| `npm run certificate -- --name "Your name"` | Issues your certificate of completion once every hands-on step passes (also on the Finish page); `npm run certificate -- --verify <file>` checks one. It is a signed record on your machine: it shows the record is unchanged since it was signed by the key it names (compare its verification code with the one on the printed certificate), not who did the work. A hands-on step counts once its tests pass on Your code in the workbench; runs on the Starter or Solution tab do not count, and recaps have no tests |
| `npm test` | Engine acceptance: every starter fails, every solution passes, and the learner journey works |
| `npm run test:browser` | Drives the real workshop UI in Chromium (`npx playwright install chromium` first) |
| `npm run test:tools` | Unit tests for the runner scripts in `icode/`, the provider adapters in `providers/` and the compare runner in `compare/` |
| `npm run local-model` | Optional: checks for Ollama, starts it and pulls a small local model for trying the course with a real model; the graded course never needs it ([docs/local-model.md](docs/local-model.md)) |
| `npm run compare` | Optional: runs the agent, golden checks, tool-call scoring and judge against real models (Ollama by default; OpenAI or Anthropic only when named with `--providers`, after a cost estimate and `--yes`) and writes a side-by-side report to `compare-results/` (git-ignored). `npm run compare -- --help` lists the options |

## Continuous integration

`.github/workflows/ci.yml` runs on every push and pull request:

- **verify:** the repository scripts' unit tests (`node --test scripts/*.test.mjs`) and a JSON check of `course.json` and every `lab.json`;
- **course:** setup, doctor, typecheck, the runner scripts' unit tests, validate, engine acceptance and browser acceptance, with the evidence uploaded as the `course-acceptance` artefact.

`.github/workflows/links.yml` checks external links: on pull requests, the links in changed Markdown files (blocking); nightly, every link, with a PR for moved pages and an issue for dead ones. Nothing merges automatically.

## Reporting a problem

In the workshop, the flag in each step header (**Report a problem with this step**) opens a new issue in the course repository with the step, track and versions filled in. You can also open one from [Issues](https://github.com/IcodeNet/icode-course-agents-evals/issues/new/choose). Never include keys, tokens or connection strings.

## Licence

[MIT](LICENSE), copyright iCode.net Limited.
