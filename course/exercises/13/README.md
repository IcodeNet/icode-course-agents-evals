# Recap: what we learned

Module 1 builds the agent itself: the loop that lets a model act through tools, the schemas that say what a tool accepts, and the limits that decide when a run ends. All of it is ordinary code, tested against a scripted model.

There is no hands-on in this step. `notes.md` is yours to fill in.

## What each step solved

### 1.1 · The agent loop

- **The problem.** A model only produces text, yet the triage agent has to look up accounts and search the knowledge base before it decides.
- **Our approach.** A loop that sends the conversation to the model, runs each requested tool, appends one tool message per result with its `toolCallId`, and stops on a text answer or a turn limit. A scripted model records what it was sent, so tests check the exact messages.
- **In production?** Yes. Teams add streaming, run independent tool calls in parallel, persist the message history so a run can resume, and record every turn as a trace (Module 5).

### 1.2 · Tool schemas and argument validation

- **The problem.** The model can send missing, mistyped, invented or extra arguments, and a tool that acts on them does real damage.
- **Our approach.** Each tool has a JSON Schema; `validateArgs` checks a useful subset and lists every error in a stable order, and `callTool` turns unknown tools, bad arguments and handler failures into text instead of exceptions.
- **In production?** Yes, with a full JSON Schema validator, and with permission checks on top: a valid call can still be one this user may not make.

### 1.3 · Stopping conditions

- **The problem.** Runs can loop, overspend or end without a decision, and an answer string alone hides which.
- **Our approach.** A final tool that ends the run with structured arguments, turn and tool-call budgets checked before spending, repeat detection with a stable `callKey`, and a stop reason on every result.
- **In production?** Yes. Teams also cap total tokens and wall-clock time, ask a person to approve risky tools, and alert when the share of runs ending in `max_turns` or `repeated_call` rises.

## Check questions

```question
id: recap-where-controls-live
prompt: Where do an agent's cost and safety controls belong?
options:
  - In the system prompt, as instructions to the model
  - In the loop and the tool layer, as code that runs whatever the model says
  - In the model provider's settings
answer: In the loop and the tool layer, as code that runs whatever the model says
explanation: >-
  Prompts guide the model, but the model can ignore them. Validation, budgets and approval steps in code hold on every
  run, and tests can prove they do.
```

```question
id: recap-stop-reasons
prompt: In a week of runs, 6% end with repeated_call. What would you look at first?
answer: The traces of those runs, to see which tool and arguments repeat and what result the model got each time. Usually an unhelpful tool result or an unclear tool description sends the model round in circles.
explanation: >-
  A stop reason tells you where to look, not why. The tool results the model saw just before the repeat usually explain
  it, which is why Module 5 records them in traces.
```

```question
id: recap-errors
prompt: Which failures should go back to the model as tool results rather than end the run?
options:
  - Only network timeouts
  - Recoverable ones such as an unknown tool, invalid arguments or a tool error, bounded by the loop's limits
  - None; any failure should end the run
answer: Recoverable ones such as an unknown tool, invalid arguments or a tool error, bounded by the loop's limits
explanation: >-
  The model can often fix its own mistake when it sees a clear message. The limits make sure a model that cannot fix it
  still stops quickly.
```

## Further reading

- [Claude docs: tool use overview](https://platform.claude.com/docs/en/agents-and-tools/tool-use/overview)
- [Understanding JSON Schema](https://json-schema.org/understanding-json-schema/reference)
- [Langfuse 101](https://github.com/IcodeNet/langfuse-101): its tool-calling and multi-agent lessons trace the same loop in a real application

**Next:** Module 2 puts the tools behind an MCP server.
