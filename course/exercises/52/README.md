# A small eval report

## Concept

Everything the course has measured ends up in front of a person deciding whether a change ships: the pass rate and its slices (Module 3), the judge's grades (Module 4), and cost and latency (step 5.2). This step renders them as **one Markdown report**: short enough to read in a minute, and plain text, so it works as a CI artefact, a pull-request comment or a page in a repository.

```markdown
# Eval report: prompt-v7 vs main
**Gate: FAIL**
- 1 regression (allowed 0): b2

## Summary          ← quality, cost and latency side by side
## By tag           ← where it is weak
## Failing cases    ← what to look at first, with reasons
```

Why it matters: numbers nobody reads change nothing. A report that leads with the decision and its reasons, and ends with the failing cases, turns an eval run into a review a person can act on.

## Theory

**Lead with the decision.** The first thing a reviewer needs is the gate's answer and why. The reasons are the same sentences the gate produced in step 3.3, so the report and the CI log agree word for word.

**Put quality next to cost and latency.** A change that adds a model turn may pass more cases while costing twice as much per ticket. Showing pass rate, cost per trace and p50/p95 latency in one table makes the trade-off a decision instead of a surprise.

**Say what the numbers cannot.** If any generation could not be priced, the total is too low, and the report says so in a note. An honest report states its own gaps; a report that hides them is trusted until the day it is wrong.

**Format for the reader.** Small costs need more decimals ($0.0039 per trace, from the invented prices in step 5.2), large ones fewer ($12.50); short durations read better in milliseconds, long ones in seconds. Percentages with one decimal are precise enough for any eval set you will run.

**Escape data in tables.** Failure reasons come from checks and judges and can contain `|` or line breaks, which would break a Markdown table and mangle the report. Escaping each cell keeps the layout intact, the same discipline as escaping the answer in the judge prompt.

**A fixed layout is testable.** Because the report is plain text produced by a pure function, a test can pin the whole layout. Dashboards are built the same way: the [eval-dashboards](https://github.com/IcodeNet/eval-dashboards) project renders the same run as HTML, Markdown, text and JSON reports, with the gate decision in each; Langfuse offers [dashboards](https://langfuse.com/docs) over live traces and scores. The Markdown report is the smallest useful version, and it needs no service at all.

## Check questions

```question
id: report-first-line
prompt: Why does the report put the gate decision and its reasons first?
options:
  - Markdown requires it
  - Because the reviewer's first question is "can this ship, and if not, why?", and the reasons point to what to fix
  - So the failing cases are hidden
answer: Because the reviewer's first question is "can this ship, and if not, why?", and the reasons point to what to fix
explanation: >-
  Order follows the reader's questions: decision, then the numbers behind it, then the detail.
```

```question
id: unpriced-note
prompt: Why does the report add a note when some generations could not be priced?
answer: Because the cost figures are then too low. The note tells the reader not to trust the total until the missing prices are added.
explanation: >-
  A report should state its own limits. A silent gap turns into a wrong decision later.
```

```question
id: escape-cells
prompt: 'A failure reason contains "a | b". What happens without escaping?'
options:
  - Nothing; Markdown ignores pipes in text
  - The pipe starts a new column, breaking the table row
  - The report fails to save
answer: The pipe starts a new column, breaking the table row
explanation: >-
  In a Markdown table, | separates columns. Data that contains it has to be escaped as \| to stay in its cell.
```

## Hands-on

Implement in `index.ts`:

- `escapeCell(text)`, `formatDuration(ms)` and `formatUsd(amount)`, the formatting helpers.
- `renderReport(input)` returns the whole report. The first `renderReport` test shows the exact layout, line by line.

The input is based on the numbers from steps 3.3 and 5.2, so the report reads like a real run.

## Recap and next

You can turn an eval run into a report a reviewer reads in a minute. **Next:** the course recap.
