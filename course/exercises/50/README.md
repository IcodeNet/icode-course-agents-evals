# Traces, observations and scores

## Concept

The eval suite tells you *whether* the agent works on the golden set. When a real ticket goes wrong in production, you need to know *what happened* on that run: which model calls it made, which tools it ran, how long each took, and what it was told. A **trace** records exactly that.

```text
trace "triage-ticket"  (session ticket-T-1042, tags: triage, billing)
└── SPAN agent-run                       3900 ms
    ├── GENERATION model-turn-1          1200 ms   820 in / 64 out tokens
    ├── TOOL lookup_account               120 ms
    ├── GENERATION model-turn-2          2200 ms   1010 in / 120 out tokens
    └── TOOL route_ticket                 180 ms
        └── EVENT ticket-routed
scores: reply-quality 4 (judge), reply-quality 3 (support lead), routed-correctly 1, user-feedback thumbs_up
```

The vocabulary in this module follows [Langfuse](https://langfuse.com/docs/observability/overview), an open-source platform for tracing and evaluating LLM applications:

- A **trace** is one request or task, here one ticket's triage run.
- **Observations** are the steps inside it. A **span** is a timed unit of work, a **generation** is a model call (with model name and token usage), a **tool** observation is a tool call, and an **event** is a point in time with no duration.
- **Scores** attach quality signals to a trace or to one observation: a number (the judge's 1–4), a boolean (routed correctly) or a category (the customer's thumbs up).
- A **session** groups related traces, such as every run for one ticket.

Why it matters: traces connect the eval world to production. The same scores your eval suite computes can be attached to live runs, and a bad score leads straight to the run that earned it.

## Theory

**Exports are flat; runs are trees.** Each observation names its parent with `parentObservationId`. To read a run you rebuild the tree: put each observation under its parent and sort siblings by start time. Exports do not promise any order, and a parent can be missing (sampling, a partial export), so an orphan becomes a root rather than disappearing.

**Durations come from timestamps.** Duration = end − start. An event has no end, so its duration is 0 and the outline does not show one. In the trace above the two model turns take 3400 ms of the 3900 ms run, which is typical: model calls dominate latency, and the tree makes that visible at a glance.

**The outline is the debugging view.** A one-line-per-step outline, indented by depth, answers most "what happened?" questions: did it look up the account before routing, did it loop, which step was slow. Tracing tools draw the same tree with timing bars.

**Scores from several sources live side by side.** `reply-quality` appears twice: once from the judge, once from a person. Keeping every value, grouped by name, is what makes the calibration from step 4.2 possible on live traffic. User feedback, the thumbs up or down, is another score; the [Langfuse reporter](https://github.com/IcodeNet/langfuse-reporter) turns those ratings into reports and can fail a build when complaints climb.

**Tags and metadata make traces findable.** Low-cardinality tags (`triage`, `billing`) and ids such as `sessionId` let you filter thousands of traces down to the ones that matter. Never put personal data in them: traces are read by many people, and sensitive fields should be masked before they are stored.

**No account needed here.** This module works on data shaped like a trace export, so it runs offline. With Langfuse, the same structure is created by its SDKs or through OpenTelemetry, and can be self-hosted or used as a cloud service.

## Check questions

```question
id: trace-vs-observation
prompt: In this model, what is the difference between a trace and an observation?
options:
  - They are the same thing
  - A trace is one whole request or task; observations are the timed steps inside it, such as model calls and tool calls
  - An observation contains many traces
answer: A trace is one whole request or task; observations are the timed steps inside it, such as model calls and tool calls
explanation: >-
  One triage run is one trace. Each model turn, tool call and event inside it is an observation, nested by parent.
```

```question
id: orphan-root
prompt: An exported observation names a parent that is not in the export. Why make it a root instead of dropping it?
answer: Because the step still happened. Dropping it would hide real work, cost or errors; showing it as a root keeps it visible while making the gap obvious.
explanation: >-
  Exports can be partial because of sampling, filters or limits. A view that silently loses data is worse than one
  that shows an incomplete tree.
```

```question
id: event-duration
prompt: Why does the event ticket-routed have no duration?
options:
  - The export is broken
  - An event marks a point in time, so it has a start but no end
  - Events are always faster than 1 ms
answer: An event marks a point in time, so it has a start but no end
explanation: >-
  Spans and generations take time; an event records that something happened at a moment, such as a ticket entering a
  queue.
```

```question
id: scores-two-sources
prompt: Why keep both reply-quality scores, from the judge and from the support lead, rather than averaging them into one?
answer: Because comparing them is how you check the judge on live traffic. Averaging would hide disagreement between the judge and people.
explanation: >-
  Scores from different sources answer different questions. Keeping each one, with a comment saying where it came
  from, preserves the evidence for calibration.
```

## Hands-on

Implement in `index.ts`:

- `durationMs(observation)`: end minus start, or 0 without an end time.
- `buildTree(observations)`: nest by `parentObservationId`, orphans as roots, siblings sorted by start time then id.
- `renderTree(roots)`: the indented outline, as in the tests.
- `scoresByName(trace)`: score values grouped by name.

`trace-export.ts` holds one invented triage run.

## Recap and next

You can turn a flat trace export back into the story of one run. **Next:** aggregate many traces into cost and latency numbers.
