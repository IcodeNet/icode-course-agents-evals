# The agent loop

## Concept

A language model on its own only produces text. An **agent** is a program that lets the model act: the model can ask for a **tool** to be run (look up an account, search the knowledge base), the program runs it, and the result goes back to the model so it can decide what to do next. The program that runs this cycle is the **agent loop**, and it is ordinary code you write and test.

```text
user message
     │
     ▼
┌─► model.next(messages) ──► text only? ──► answer, stop
│        │
│        ▼ tool calls
│   run each tool, in order
│        │
│        ▼
└── append a tool message per result
```

Why it matters: the model decides *what* to do, but the loop decides *what actually happens*: which tools exist, what the model sees, and when the run ends. Every safety and cost control in an agent lives in this loop, not in the prompt.

## Theory

**Messages are the agent's whole memory.** Most chat model APIs are stateless (some offer server-side conversation state as an option): each call sends the full conversation so far. The loop keeps an array of messages and appends to it: the user's message, each assistant reply, and one **tool message** per tool result. A tool message carries the `toolCallId` of the call it answers, so the model can match results to requests when it asked for several at once.

**A tool call is a request, not an action.** When the model "calls" `lookup_account`, it returns structured data (a name and arguments) and the loop chooses whether and how to run it. The [tool use guide in the Claude docs](https://platform.claude.com/docs/en/agents-and-tools/tool-use/overview) describes the same cycle for a real API: the model returns tool-use blocks, your code runs them and sends back tool results.

**Results go back as text.** Tools return data; the model reads text. This loop sends `JSON.stringify(result)`, which keeps structure the model can read and that tests can compare exactly.

**The loop needs a limit.** A model can keep asking for tools forever, through a bug in a tool, a confusing result or a bad prompt. `maxTurns` caps the number of model calls, and the result says why the run stopped (`answer` or `max_turns`), so callers and evals can tell a real answer from a run that gave up. Step 1.3 adds more stopping conditions.

**A scripted model makes the loop testable.** `scriptedModel` returns turns you write in advance and records what it was sent (`seen`). That lets a test assert the exact messages the loop produced, including the tool results, with no network and no randomness. It copies the messages on each call, because the loop keeps appending to the same array.

## Check questions

```question
id: who-runs-tools
prompt: The model's reply contains a tool call to lookup_account. Who runs the tool?
options:
  - The model runs it inside the provider's servers
  - The agent loop, your code, which decides whether to run it and sends the result back
  - Nobody; the tool call is the final answer
answer: The agent loop, your code, which decides whether to run it and sends the result back
explanation: >-
  A tool call is structured output asking for an action. The host program runs the tool (or refuses to), then appends
  the result as a tool message so the model can continue.
```

```question
id: why-tool-call-id
prompt: Why does each tool message carry the toolCallId of the call it answers?
answer: Because one model turn can request several tools, and the model has to know which result belongs to which request.
explanation: >-
  Two calls to search_kb with different queries produce two results. The id ties each result to its call, so the order
  of results never has to carry meaning.
```

```question
id: stateless-model
prompt: On the second model call, what does the loop send?
options:
  - Only the latest tool result
  - The whole conversation so far, including the user message, the assistant's tool calls and the tool results
  - Nothing; the model remembers the first call
answer: The whole conversation so far, including the user message, the assistant's tool calls and the tool results
explanation: >-
  Most chat model APIs keep no state between calls. The message array is the agent's memory, which is also why long runs get
  slower and more expensive with each turn.
```

```question
id: why-stop-reason
prompt: Why return stopReason as well as the answer?
answer: So callers and evals can tell a genuine answer from a run that hit the turn limit, rather than treating an empty or partial answer as success.
explanation: >-
  "Stopped at the limit" is a failure mode worth counting. An eval that only reads the answer text hides it.
```

## Hands-on

Implement in `index.ts`:

- `scriptedModel(turns)` returns a model whose `next(messages)` returns the turns in order, records a copy of `messages` in `seen` on each call, and throws `Script exhausted` when the turns run out.
- `runAgent(model, tools, userMessage, maxTurns = 5)` runs the loop above. An assistant message has `content` (the reply's text, or `""`) and `toolCalls` only when there are some. Each tool result becomes `{ role: "tool", toolCallId, content: JSON.stringify(result) }`. Return `{ answer, stopReason, turns, messages }`.

`harbourTools` holds two Harbour Analytics tools with fixed data. In this step every tool the model asks for exists; step 1.2 handles the ones that do not.

## Recap and next

You have a working agent loop with a turn limit, tested against a scripted model. **Next:** tool schemas, and checking the model's arguments before any tool runs.
