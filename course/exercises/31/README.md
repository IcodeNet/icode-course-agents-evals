# Tool-call correctness

## Concept

An agent can write a perfect reply and still do the wrong thing. If the triage agent says "passed to our billing team" but calls `route_ticket` with `category: "access"`, the customer waits in the wrong queue. For agents, the **actions** are often the most important output, and they are easier to grade than prose: a tool call is structured data.

**Tool-call correctness** compares the calls the agent made (taken from its transcript) with the calls the case expects:

```text
expected:  lookup_account            route_ticket {category: billing, priority: high}
actual:    lookup_account  search_kb route_ticket {category: billing, priority: high, reason: "…"}
                              │
                              └── extra call: lowers precision; fails the case only if extras are not allowed
```

Why it matters: most costly agent failures are action failures, such as the wrong team, a missed lookup or a duplicate refund. Grading calls catches them directly, without parsing the reply.

## Theory

**Match on what the case cares about.** An expected call names a tool and, optionally, a **subset** of its arguments. `{ name: "route_ticket", args: { category: "billing", priority: "high" } }` ignores `reason`, which is free text that changes every run. Over-specifying expected arguments makes cases brittle in the same way `exact` checks are.

**Compare values by content.** Arguments can hold arrays and objects. `["vip"]` from one run and `["vip"]` from another are different objects in memory but equal in meaning, so the comparison is a deep equality check.

**Order matters sometimes.** Looking up the account before routing is part of the procedure: `in_order` requires matches to appear in the expected sequence. Two independent lookups can happen in either order: `any_order` accepts that. Choose per case.

**Precision and recall summarise the calls.**

- **Recall** = matched expected calls / expected calls. Low recall means the agent skipped something it should have done.
- **Precision** = matched calls / calls made. Low precision means it did things nobody asked for.

Each is defined as 1 when its denominator is zero, so a case that expects no calls and gets none scores perfectly. Precision and recall show *how* a run differs; the case's `pass` is the decision.

**Matching is greedy.** Each expected call takes the first actual call that fits. With overlapping argument subsets, a greedy match can report a call as missing when a different pairing would have matched everything, so list a case's most specific expected call first.

**Each call counts once.** If a case expects two searches and the agent made one, one expected search stays missing. Matching each actual call to at most one expected call keeps the counts honest.

**Extra calls are a policy decision.** An extra `search_kb` is harmless and costs a little; an extra `route_ticket` routes the ticket twice. `allowExtra` lets a case say which kind it is. Cases for tools with side effects should not allow extras.

## Check questions

```question
id: subset-args
prompt: Why does the expected route_ticket call list category and priority but not reason?
options:
  - reason is optional in the schema
  - reason is free text that changes between runs; the case checks only the arguments that decide the outcome
  - The checker cannot compare strings
answer: reason is free text that changes between runs; the case checks only the arguments that decide the outcome
explanation: >-
  Matching a subset of arguments keeps the case focused on what matters. Free text belongs to other checks, or to a
  judge (Module 4).
```

```question
id: precision-recall
prompt: 'A case expects two calls. The agent makes three: both expected ones and an extra search. What are precision and recall?'
options:
  - precision 1, recall 2/3
  - precision 2/3, recall 1
  - precision 2/3, recall 2/3
answer: precision 2/3, recall 1
explanation: >-
  Both expected calls were made, so recall is 2/2. Of the three calls made, two matched, so precision is 2/3.
```

```question
id: allow-extra
prompt: When should a case not allow extra tool calls?
answer: When the tool has side effects, such as routing a ticket, sending an email or issuing a refund, because doing it twice or unasked is itself a failure.
explanation: >-
  Extra read-only calls cost time and money but change nothing. Extra calls to tools that act are bugs, and the case
  should fail on them.
```

```question
id: wrong-arg
prompt: The agent calls route_ticket with the wrong category. How does the score show it?
answer: The expected route_ticket call is missing and the actual one is unexpected, so both precision and recall drop and the case fails.
explanation: >-
  A call with the wrong arguments does not match the expected call. Reporting it as both missing and unexpected tells
  the reader exactly which call went wrong.
```

## Hands-on

Implement in `index.ts`:

- `extractToolCalls(messages)` returns every tool call from the assistant messages, in order.
- `callMatches(expected, actual)` is true when the names match and every expected argument deep-equals the actual one.
- `scoreToolCalls(expected, actual, options)` returns `{ pass, precision, recall, missing, unexpected }` following the matching rules in the doc comment.

## Recap and next

You can grade the agent's actions as well as its words. **Next:** roll case results up into pass rates, compare runs, and gate a release in CI.
