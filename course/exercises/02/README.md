# Recap: what we learned

Module 0 sets out what the course builds, a support-triage agent for Harbour Analytics and the eval suite that measures it, and the two habits the rest depends on: parse input at the boundary, and measure against a baseline.

There is no hands-on in this step. `notes.md` is yours to fill in.

## What each step solved

### 0.1 · What you build in this course

- **The problem.** Tickets arrive as untrusted data from several channels, and there is no reference point for judging whether an agent helps.
- **Our approach.** `parseTicket` turns unknown input into a typed `Ticket` or a named error, and `keywordCategory` is an ordered keyword baseline with a documented blind spot.
- **In production?** Yes, with more. Teams parse with a schema library so the type and the check come from one definition, log rejected input for review, and keep the baseline running in the eval suite so every model change is compared with it.

## Check questions

```question
id: recap-baseline-blind-spot
prompt: The baseline routes "Why did you take money twice?" to other. What does that tell you?
options:
  - The ticket data is wrong
  - Keyword rules miss paraphrases, which is the gap a model-based agent has to close, and an eval has to measure
  - Keyword baselines are useless and should be deleted
answer: Keyword rules miss paraphrases, which is the gap a model-based agent has to close, and an eval has to measure
explanation: >-
  The baseline is useful precisely because its failures are known. Cases like this one belong in the golden set, so
  you can show that the agent fixes them without breaking the easy ones.
```

```question
id: recap-deterministic
prompt: Which parts of an AI agent can be tested with ordinary, deterministic unit tests?
answer: Everything around the model, such as input parsing, the agent loop, tool argument validation, stopping rules, scoring and reporting, using a fake model that returns scripted responses.
explanation: >-
  Only the model's own output is unpredictable. Replacing it with a scripted fake leaves ordinary code that should
  behave the same way every time, so it can be tested the usual way.
```

```question
id: recap-compare-against
prompt: What should the agent's score be compared against, and why?
options:
  - Nothing; a high score on its own proves the agent is good
  - The keyword baseline on the same tickets, because the agent has to beat a cheap, simple rule to justify its cost and latency
  - A score from a different set of tickets
answer: The keyword baseline on the same tickets, because the agent has to beat a cheap, simple rule to justify its cost and latency
explanation: >-
  A score means something only next to a reference measured the same way. Comparing on the same tickets keeps the
  comparison fair, and the baseline sets the bar a model has to clear.
```

## Further reading

- [Claude docs: define your success criteria](https://platform.claude.com/docs/en/test-and-evaluate/develop-tests#define-your-success-criteria)
- [Vitest: getting started](https://vitest.dev/guide/)
- Icode Workshop, the engine this course runs in: [IcodeNet/Icode-workshop](https://github.com/IcodeNet/Icode-workshop)

**Next:** Module 1 builds the agent loop around a scripted model.
