# Recap: what we learned

Module 5 connects the eval suite to what happens on real runs: traces that record each run step by step, aggregates that say what the agent costs and how long it takes, and a report that puts quality, cost and latency in front of a reviewer. It ends the course, so this recap also looks back over the whole build.

There is no hands-on in this step. `notes.md` is yours to fill in.

## What each step solved

### 5.1 · Traces, observations and scores

- **The problem.** When one run goes wrong, you need to see what it did, in order, with timings, and the eval scores need a home on live runs.
- **Our approach.** Rebuild the tree from a flat export by parent id, keep orphans as roots, draw an indented outline with durations, and group scores by name so judge and human scores sit side by side.
- **In production?** Yes, with a tracing SDK or OpenTelemetry doing the recording, sampling for high volume, masking of personal data before it is stored, and links from alerts straight to traces.

### 5.2 · Cost and latency aggregation

- **The problem.** Quality alone hides what a change costs and how long customers wait.
- **Our approach.** Price each generation from tokens and a dated price table, flag what cannot be priced, measure end-to-end latency per trace, and report p50, p95 and per-model totals.
- **In production?** Yes, with prices maintained as configuration, cost budgets and alerts, and latency broken down by step to find the slow one.

### 5.3 · A small eval report

- **The problem.** Numbers spread across logs and tools do not get read.
- **Our approach.** One Markdown page: the gate decision and reasons first, quality, cost and latency together, slices by tag, failing cases with reasons, honest notes about gaps, and escaped table cells.
- **In production?** Yes, posted on each pull request and kept as a CI artefact, with an HTML dashboard for trends across runs.

## Looking back: the whole build

| Module | You built | The habit behind it |
|---|---|---|
| 0 | Ticket parsing and a keyword baseline | Parse at the boundary; measure against a baseline |
| 1 | The agent loop, tool validation, stopping conditions | Controls live in code, not in the prompt |
| 2 | An MCP server and client, tested in-process | Shared tools behind a protocol, errors that reach the right reader |
| 3 | Golden sets, tool-call grading, a regression gate | "It works" means "it passes the cases" |
| 4 | A rubric-based judge, calibration, bias checks | Trust a judge only after checking it against people |
| 5 | Traces, cost and latency, a report | Quality, cost and latency are judged together |

## Try it with real models

This part is optional, costs nothing unless you choose a paid provider, and is not graded. Once the course is done, `npm run compare` in `course/` runs the course's reference triage agent, golden checks, tool-call scoring and judge (the solution code, not your own files) against real models: a free local model through Ollama by default, and OpenAI or Anthropic only when you name them with `--providers` or `--judge` and confirm a cost estimate. It writes a side-by-side report of pass rate per repeat, tool-call accuracy, format errors, cost and latency. The guide [docs/real-models.md](https://github.com/IcodeNet/icode-course-agents-evals/blob/main/docs/real-models.md) in the course repository covers set-up, keys, options and how to read the report.

## Check questions

```question
id: recap-trace-to-case
prompt: A trace from production shows the agent routed a refund dispute to access. What should happen next, using what the course built?
answer: Read the trace to see which tool results and model turns led there, add the ticket (anonymised) to the golden set as a case with a tool-call check for category billing, fix the prompt or tool description, and let the regression gate prove the fix and guard it from then on.
explanation: >-
  Traces explain one failure; the golden set makes sure it stays fixed. Every production bug should become a case.
```

```question
id: recap-three-numbers
prompt: Which three kinds of number should a reviewer see together before approving an agent change?
options:
  - Lines of code, test count and build time
  - Quality (pass rate and its slices), cost per run, and latency percentiles
  - Token count, model name and prompt length
answer: Quality (pass rate and its slices), cost per run, and latency percentiles
explanation: >-
  A change can trade one for another. Seeing all three at once is what turns the trade into a decision.
```

```question
id: recap-offline
prompt: The course used scripted models throughout. What do you still need before relying on these evals for a real agent?
answer: Runs against the real model, a golden set drawn from real (anonymised) tickets, a judge calibrated on human labels from that traffic, and real prices. The code you wrote stays the same; the data and the model change.
explanation: >-
  The scripted fakes test the machinery. Evidence about a real agent needs real outputs, real cases and real labels.
```

## Further reading

- [Langfuse documentation](https://langfuse.com/docs): tracing, scores, datasets and dashboards
- [Langfuse: observability overview](https://langfuse.com/docs/observability/overview)
- [Langfuse: token and cost tracking](https://langfuse.com/docs/observability/features/token-and-cost-tracking)
- [Langfuse 101](https://github.com/IcodeNet/langfuse-101): a hands-on series on tracing, prompts, scores, evaluations and dashboards with Langfuse
- [eval-dashboards](https://github.com/IcodeNet/eval-dashboards): evaluation artefacts and reports with gate decisions
- [Langfuse reporter](https://github.com/IcodeNet/langfuse-reporter): joins user ratings in Langfuse to the questions and answers they were given on, hides personal data, writes Excel, CSV or JSON reports, and can fail a build when a complaint rate climbs

**Next:** you have finished the course. Take the triage agent and its eval suite to a real model, or bring the same structure to an agent of your own.
