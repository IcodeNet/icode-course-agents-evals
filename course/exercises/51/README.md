# Cost and latency aggregation

## Concept

One trace tells the story of one run. Running a service needs the story of thousands: what the triage agent costs per ticket, how long customers wait, and which model the money goes to. This step rolls traces up into those numbers.

```text
traces ──► each generation: tokens × price ──► cost per trace, total, per model
       └─► each trace: latest end − earliest start ──► latency p50, p95, max
```

| Number | Question it answers |
|---|---|
| Cost per trace | What does triaging one ticket cost? |
| Cost by model | Where does the money go, and is the big model earning its price? |
| Unpriced generations | Is any model missing from the price table, so the total is too low? |
| Latency p50 | How long does a typical ticket take? |
| Latency p95 | How long do the slowest one in twenty take? |

Why it matters: a prompt change that adds a model turn can double cost and latency while improving quality a little. Without these numbers next to the eval results, nobody sees the trade.

## Theory

**Cost comes from tokens.** Model providers usually charge per token, with different prices for input and output, quoted per million tokens. A generation's cost is:

```text
cost = input tokens × input price / 1,000,000 + output tokens × output price / 1,000,000
```

The prices in this step are invented for the exercise. Real prices change, so a price table is configuration with a date on it, not a constant in code. Tracing tools such as Langfuse can [infer cost from token usage and model prices](https://langfuse.com/docs/observability/features/token-and-cost-tracking), or record the cost your code reports.

**Never price what you cannot price.** `harbour-experimental` has no entry in the table. Counting it as free would make the total look better than it is. The aggregate keeps its tokens, marks the model `priced: false` and counts it in `unpricedGenerations`, so the gap is visible.

**Input tokens add up across turns.** Each turn resends the whole conversation (step 1.1), so the second turn's input is larger than the first's. Long agent runs get more expensive per turn, which is one reason the stopping limits in step 1.3 matter.

**Latency is end-to-end.** A trace's latency runs from its earliest start to its latest end. Summing step durations would be wrong, since steps can overlap (parallel tool calls), and leaving out gaps between steps would undercount.

**Use percentiles, not the average.** Latency is skewed: most tickets are quick, a few are very slow. One 8-second run lifts the average for everyone without saying who waited. Percentiles describe the distribution: p50 is the typical run and p95 the slow tail. This step uses the **nearest-rank** method: sort the values and take the one at rank ⌈p/100 × n⌉. For latencies 1500, 2000, 2500, 3900 and 8000 ms, p50 is rank 3 (2500 ms) and p95 is rank 5 (8000 ms). With five values p95 is simply the maximum, which is a reminder that tail percentiles need many samples to mean much.

**Report them with quality.** Cost and latency belong in the same report as the pass rate (next step), so a change is judged on all three at once.

## Check questions

```question
id: unpriced-model
prompt: A generation uses a model that is not in the price table. Why not count its cost as 0?
options:
  - Because 0 cannot be added to other costs
  - Because that would understate the total; the model is marked unpriced and counted, so the gap is visible
  - Because unpriced models are always free
answer: Because that would understate the total; the model is marked unpriced and counted, so the gap is visible
explanation: >-
  A missing price is missing data, not a free model. Making it visible prompts someone to add the price instead of
  trusting a total that is too low.
```

```question
id: p95-vs-mean
prompt: Why report p95 latency rather than only the average?
answer: Latency is skewed by a few slow runs. The average mixes them into everyone's number, while p95 shows how long the slowest one in twenty actually waits.
explanation: >-
  Users feel the slow tail. Percentiles describe the distribution; the mean hides its shape.
```

```question
id: nearest-rank
prompt: 'Latencies are 1500, 2000, 2500, 3900 and 8000 ms. Using nearest rank, what is p50?'
options:
  - "2500"
  - "3580"
  - "2000"
answer: "2500"
explanation: >-
  Rank = ceil(0.5 × 5) = 3, and the third value in sorted order is 2500 ms. The mean (3580 ms) is pulled up by the one
  slow run.
```

```question
id: latency-not-sum
prompt: Why is a trace's latency taken from its earliest start to its latest end, rather than the sum of its steps?
answer: Steps can overlap, as parallel tool calls do, and there can be gaps between them. Only the wall-clock span from first start to last end is what the user waits.
explanation: >-
  Summing durations double-counts overlapping work and ignores waiting between steps.
```

## Hands-on

Implement in `index.ts`:

- `generationCost(observation, prices)`: dollars for one generation, or `undefined` when it cannot be priced.
- `traceLatencyMs(trace)`: earliest start to latest end.
- `percentile(values, p)`: nearest rank, without changing the caller's list.
- `aggregate(traces, prices)`: totals, per-model breakdown, unpriced count and latency percentiles.

`traces.ts` holds five invented traces and an invented price table.

## Recap and next

You can say what the agent costs and how long it takes, honestly, including what you could not price. **Next:** put quality, cost and latency into one report.
