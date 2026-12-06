# Tool schemas and argument validation

## Concept

The model can only use a tool it knows about. Each tool is offered to the model as a **definition**: a name, a description written for the model, and an **input schema** in [JSON Schema](https://json-schema.org/understanding-json-schema/reference) that says which arguments the tool takes. The model reads the definitions and produces tool calls whose arguments are supposed to match.

"Supposed to" is the point of this step. A model can leave out a required field, invent a category that does not exist, pass `"24"` instead of `24`, or add an argument nobody asked for. Before any tool runs, the host checks the arguments against the same schema it showed the model.

```text
model's tool call ──► known tool? ──► arguments valid? ──► run handler ──► result
                          │ no              │ no                │ throws
                          ▼                 ▼                   ▼
                    "Unknown tool"   "Invalid arguments …"   "<tool> failed: …"
                                 (sent back to the model as text)
```

Why it matters: tools change real things. `route_ticket` with `category: "sales"` would drop a ticket into a queue nobody watches. Validation turns a silent mistake into a clear message the model can correct on its next turn.

## Theory

**One schema, two jobs.** The input schema tells the model what to send and tells your code what to accept. Keeping both jobs on one definition means they cannot drift apart. Real APIs take the same shape: the [Claude tool use docs](https://platform.claude.com/docs/en/agents-and-tools/tool-use/overview) define each tool with `name`, `description` and `input_schema`, and an MCP server lists tools with an `inputSchema` (Module 2).

**A small subset goes a long way.** This step supports `type` (`string`, `number`, `integer`, `boolean`), `enum`, `minLength`, `minimum`, `maximum`, `required` and `additionalProperties: false`. In production you use a full JSON Schema validator, but writing the subset yourself shows exactly what each keyword buys you:

- `enum` stops invented categories.
- `integer` with `minimum` and `maximum` stops `slaHours: 0` and `slaHours: 2.5`.
- `minLength` on `reason` stops one-word reasons that nobody can audit later.
- `additionalProperties: false` stops arguments the tool would silently ignore.

**Report every problem, in a stable order.** A model fixes its call faster when it sees all the problems at once, and tests stay readable when the order is fixed: missing properties first, then each argument in the order it was sent.

**Errors are results, not exceptions.** `callTool` never throws. An unknown tool, bad arguments or a failing handler all come back as `{ ok: false, error }` with plain text. The loop sends that text to the model as the tool result, and the model can retry. Throwing would end the whole run over a mistake the model could have fixed.

**Descriptions are prompts.** The model chooses tools from their descriptions. "Call once, when you are sure" on `route_ticket` is an instruction, and evals in Module 3 check whether the model follows it.

## Check questions

```question
id: why-validate
prompt: The model was shown the schema for route_ticket. Why validate its arguments anyway?
options:
  - JSON Schema requires it
  - Models do not always follow the schema, and a tool that acts on bad arguments can do real damage
  - Validation makes the model faster
answer: Models do not always follow the schema, and a tool that acts on bad arguments can do real damage
explanation: >-
  The schema in the prompt is guidance for the model. The check in your code is the guarantee. Treat tool arguments as
  untrusted input, like any other data that comes from outside your program.
```

```question
id: error-as-result
prompt: Why does callTool return an error message instead of throwing?
answer: So the loop can send the message back to the model as a tool result, giving it the chance to correct the call, instead of ending the run.
explanation: >-
  Most tool failures are recoverable: a missing field, a misspelt name. Returning text keeps the agent going, while
  limits in the loop (step 1.3) stop a model that keeps failing.
```

```question
id: additional-properties
prompt: 'The model sends route_ticket an extra argument, assignee: "sam". The schema has additionalProperties: false. What happens?'
options:
  - The extra argument is ignored and the tool runs
  - Validation fails with 'unexpected property "assignee"' and the handler does not run
  - The ticket is assigned to sam
answer: Validation fails with 'unexpected property "assignee"' and the handler does not run
explanation: >-
  Without the rule, the tool would run and silently ignore the assignee, and the model would believe it had assigned
  the ticket. Rejecting it tells the model the tool cannot do that.
```

```question
id: integer-type
prompt: Why is slaHours an integer with a minimum and maximum rather than a plain number?
answer: Because the business rule is whole hours from 1 to 72. The schema states the rule, so the model is told it and the code enforces it.
explanation: >-
  A plain number would accept 0, -5 or 2.5. Each constraint you write down is one less way for a confident but wrong
  model to get through.
```

## Hands-on

Implement in `index.ts`:

- `validateArgs(schema, args)` returns `{ ok: true, value }` or `{ ok: false, errors }`. Read the error messages and their order in the tests and in the starter's comments.
- `callTool(definitions, handlers, name, args)` finds the tool, validates, runs the handler, and returns `{ ok: true, result }` or `{ ok: false, error }` without ever throwing.

## Recap and next

You can describe tools to a model and refuse calls that do not match. **Next:** the loop uses `callTool`-style results, and gains the stopping conditions a real agent needs.
