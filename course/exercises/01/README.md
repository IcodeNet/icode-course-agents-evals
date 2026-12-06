# What you build in this course

## Concept

Harbour Analytics is a fictional company that sells a data analytics product. Its support desk gets tickets about invoices, locked accounts, broken exports and error pages. In this course you build a **support-triage agent** for that desk: a program that reads a ticket, looks things up with tools, and routes the ticket to the right team with a priority and a reason. Then you build the part most teams skip: the **eval suite** that tells you, with numbers, whether the agent is any good.

```text
Module 0   Welcome: the ticket model and a baseline to beat
Module 1   Agents and tool use: the loop, tool schemas, stopping conditions
Module 2   MCP: a tiny tool server, tested in-process, and a client for the agent
Module 3   Eval datasets and metrics: golden sets, checks, pass rates, CI gates
Module 4   LLM-as-judge: rubrics, calibration, agreement and bias
Module 5   Tracing and dashboards: traces, cost and latency, an eval report
```

Everything runs offline. Wherever a real system calls a language model, this course uses a **scripted fake**: a model or judge that returns responses you write in advance. That makes every test deterministic and free, and it puts the focus where the engineering is: the loop around the model, the contracts with tools, and the measurements.

Why it matters: an agent that looks right in a demo can still route one ticket in five to the wrong team. Without an eval suite nobody finds out until customers complain. With one, every change to a prompt, a tool or a model is checked against the same cases before it ships.

## Theory

**How a step works.** Each step has a lesson (this page), a starter (**Starter**), tests and a reference solution (**Solution**). You edit your copy in **Your code** and press **Run tests**. A starter fails with `Not implemented: <function>` until you write the function. The tests are the specification, so read them first. **Compare** shows your code next to the solution when you are stuck, and **Reset your code to the starter** brings the starter back and keeps a backup. Your work is saved in `.workshop/` in the course folder.

**Parse at the boundary.** Tickets arrive from email, a web form and an API, so a ticket is untrusted input until it is checked. `parseTicket` turns unknown data into a typed `Ticket` or fails with a message that names the bad field. Every later step can then rely on the type instead of re-checking.

**Start with a baseline.** Before building anything clever, write the simplest thing that could work and measure it. Here that is `keywordCategory`: a list of keywords per category, checked in order. A baseline gives you a number to beat. If the agent cannot beat a keyword list on your own tickets, it is not worth its cost and latency.

**Know the baseline's blind spots.** "Why did you take money twice this month?" is a billing ticket with no billing keyword in it. Keyword rules miss paraphrases, while a language model handles them well, which is why teams reach for a model. The same flexibility makes a model's output hard to predict, which is why the second half of the course is about evals.

## Check questions

```question
id: why-fake-model
prompt: Why does this course use a scripted fake model instead of calling a real one?
options:
  - Real models cannot call tools
  - A scripted model returns known responses, so tests are deterministic, free and runnable offline
  - Scripted models are more accurate than real ones
answer: A scripted model returns known responses, so tests are deterministic, free and runnable offline
explanation: >-
  The code around the model (the loop, tool validation, scoring, reporting) is ordinary software and deserves ordinary
  tests. A fake that returns fixed responses lets those tests run the same way every time, with no key or bill.
```

```question
id: why-baseline
prompt: Why write a keyword baseline before building the agent?
answer: It gives a cheap, measurable reference. The agent has to beat it on the same tickets to justify its extra cost, latency and unpredictability.
explanation: >-
  Without a baseline you cannot tell whether a model adds value. A simple rule-based score on the same cases turns
  "the agent seems good" into "the agent gets 18 more tickets right out of 100".
```

```question
id: parse-boundary
prompt: Where should a ticket from an external form be validated?
options:
  - Inside every function that reads a field
  - Once, where it enters the system, turning unknown data into a typed Ticket or a clear error
  - Nowhere; TypeScript types check it at run time
answer: Once, where it enters the system, turning unknown data into a typed Ticket or a clear error
explanation: >-
  TypeScript types disappear at run time, so they cannot check incoming data. Parsing once at the boundary means the
  rest of the code can trust the type.
```

## Hands-on

Implement in `index.ts`:

- `parseTicket(raw)` returns a `Ticket` with `id`, `customer`, `subject` and `body` trimmed. Anything that is not a plain object throws `Invalid ticket: not an object`. The first field (in that order) that is missing, not text, or blank throws `Invalid ticket: <field>`. Extra fields are dropped.
- `keywordCategory(ticket)` returns the first category in `KEYWORDS` with a keyword in the subject or body, ignoring case, or `"other"`.

The last test documents the baseline's blind spot: it passes when your baseline misses the paraphrased billing ticket, as it should.

## Recap and next

You have the ticket model every later step uses and a baseline to beat. **Next:** the Module 0 recap, then Module 1 builds the agent loop.
