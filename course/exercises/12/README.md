# Stopping conditions

## Concept

An agent run has to end, and *how* it ends matters as much as the answer. The triage agent has a natural finish: it calls `route_ticket` once it has decided. It can also go wrong in ways that never finish on their own: asking for the same search again and again, or calling tool after tool without deciding. This step gives the loop explicit **stopping conditions** and reports which one fired.

| Stop reason | When | What it usually means |
|---|---|---|
| `final_tool` | `route_ticket` succeeded | The agent made its decision (the normal end) |
| `answer` | The model replied with text only | It needs a person, or it is explaining why it cannot act |
| `repeated_call` | The same call (name and arguments) would run once too often | The model is stuck in a loop |
| `max_tool_calls` | The tool budget is spent | Too much work for one ticket, or a runaway plan |
| `max_turns` | The turn budget is spent | The model never settled |

Why it matters: every tool call costs time and money, and some tools have side effects. Budgets bound the worst case of a single run, and a stop reason turns "the agent did something odd" into a number you can count in evals and dashboards.

## Theory

**A final tool makes the decision structured.** Instead of parsing the answer text for a category, the agent ends by calling `route_ticket` with validated arguments. The run's result carries those arguments as `final`, ready for code to act on and for evals to compare. The run only ends this way when the call *succeeded*: if the queue is offline, the model gets the error and can say so.

**Errors stay inside the conversation.** A tool that throws, or a tool name the model invented, becomes a tool message like `{"error":"no such customer"}`. The model reads it and can correct itself, for example by retrying with the full customer name. This is the same idea as `callTool` in step 1.2, inside the loop.

**Repeats need a stable key.** `{ query: "invoice", limit: 5 }` and `{ limit: 5, query: "invoice" }` are the same call, written with keys in a different order. `callKey` sorts object keys at every level before turning the arguments into text, so equal calls get equal keys. Arrays keep their order, because `[1, 2]` and `[2, 1]` can mean different things.

**Check the budget before you spend it.** The tool-call limit is checked *before* a call runs, so `maxToolCalls: 2` means at most two calls ever run. The repeat limit works the same way: with `maxRepeats: 2`, a third identical call stops the run before it executes.

**Limits are a backstop, not a strategy.** Good prompts and tool descriptions keep most runs short. Limits make sure the rare bad run is cheap and visible. Pick them from data: look at the turn and tool counts of real runs (Module 5) and set limits comfortably above the normal range.

## Check questions

```question
id: final-tool-why
prompt: Why end the triage run with a route_ticket tool call rather than reading the category from the answer text?
options:
  - Tool calls are cheaper than text
  - The decision arrives as schema-checked arguments that code can act on and evals can compare exactly
  - The model cannot write text after a tool call
answer: The decision arrives as schema-checked arguments that code can act on and evals can compare exactly
explanation: >-
  Parsing "I think this is probably billing" is fragile. A final tool with an enum for category gives you a value that
  is valid by construction.
```

```question
id: repeat-key
prompt: Why does callKey sort object keys before comparing calls?
answer: Because the same arguments can be written with keys in a different order, and they must count as the same call or the repeat check misses a loop.
explanation: >-
  JSON.stringify keeps insertion order, so {a:1,b:2} and {b:2,a:1} give different strings. Sorting first makes equal
  arguments produce equal keys.
```

```question
id: failed-final-tool
prompt: route_ticket throws "queue offline". What should the loop do?
options:
  - Stop with final_tool, since the model chose to route
  - Send the error back as a tool result and continue, so the model can retry or explain
  - Throw and end the program
answer: Send the error back as a tool result and continue, so the model can retry or explain
explanation: >-
  The decision did not take effect, so the run has not finished. Reporting final_tool here would claim a ticket was
  routed when it was not.
```

```question
id: budget-before
prompt: With maxToolCalls set to 2, how many tool calls can run at most?
options:
  - "2"
  - "3"
  - It depends on the number of turns
answer: "2"
explanation: >-
  The loop checks the budget before each call, so the call that would be the third never runs. Checking afterwards
  would let one call over the limit execute, which matters for tools with side effects.
```

## Hands-on

Implement in `index.ts`:

- `callKey(call)` returns `name:` followed by the arguments as JSON, with object keys sorted at every level.
- `runAgent(model, tools, userMessage, limits)` runs the loop with every stopping condition in the table, and returns `{ stopReason, answer, final?, turns, toolCalls, messages }`. The starter's comments list the order of checks for each tool call.

`scriptedModel` is provided, the one you wrote in step 1.1 without `seen`.

## Recap and next

Your loop ends for a reason it can name, and tool failures become information the model can use. **Next:** the Module 1 recap.
