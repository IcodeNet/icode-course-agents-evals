# Recap: what we learned

Module 3 builds the measuring side of the course: a golden set with deterministic checks for the agent's replies, a grader for its tool calls, and a gate that turns a whole run into a decision CI can enforce.

There is no hands-on in this step. `notes.md` is yours to fill in.

## What each step solved

### 3.1 · Golden sets and checks

- **The problem.** "It seems better" is not evidence, and checking replies by eye does not scale or repeat.
- **Our approach.** Tagged golden cases with `exact`, `contains`, `not_contains` and `regex` checks, failures that say what was wrong, and a dataset validator that catches duplicate ids, empty cases and broken patterns.
- **In production?** Yes. Teams keep the golden set in version control, add a case for every bug fixed, draw new cases from real (anonymised) traffic, and store datasets where runs can be compared over time.

### 3.2 · Tool-call correctness

- **The problem.** A good reply can hide a wrong action, and actions are what cost money.
- **Our approach.** Extract the calls from the transcript, match each expected call to an actual one by name and a subset of arguments, respect order where it matters, and report precision, recall, missing and unexpected calls.
- **In production?** Yes. Teams also check the arguments of side-effecting tools more strictly, and score the final state (was the ticket in the right queue?) as well as the calls.

### 3.3 · Pass rates and regression gates

- **The problem.** One headline number hides trade-offs between cases and slices.
- **Our approach.** Overall and per-tag pass rates, a case-by-case comparison with the baseline, and a written policy that fails with readable reasons.
- **In production?** Yes, with repeated runs for noisy cases, confidence intervals or paired comparisons for small changes, and the report published as a CI artefact for reviewers.

## Check questions

```question
id: recap-which-check
prompt: Match the failure to the check. The agent must never promise a refund, must mention article KB-12, and must route billing tickets to billing. Which three checks do you write?
answer: A not_contains check for the refund promise, a contains or regex check for KB-12, and a tool-call check that route_ticket was called with category billing.
explanation: >-
  Each requirement gets the simplest check that catches its failure. The routing requirement is about an action, so it
  is checked on the tool call, not on the reply text.
```

```question
id: recap-gate-purpose
prompt: What is the main job of a regression gate?
options:
  - To make the pass rate as high as possible
  - To stop a change that breaks cases that pass in the baseline, or drops a critical slice below its bar, from merging without a decision
  - To replace code review
answer: To stop a change that breaks cases that pass in the baseline, or drops a critical slice below its bar, from merging without a decision
explanation: >-
  The gate turns the team's quality policy into an automatic check. A person can still override it, but not by
  accident.
```

```question
id: recap-dataset-is-code
prompt: Why treat the golden set like code, reviewed and versioned?
answer: Because it defines what "working" means. Changing a case or deleting one changes the result as surely as changing the agent does.
explanation: >-
  A pass rate is only as trustworthy as the cases behind it, so changes to them need the same scrutiny as code.
```

## Further reading

- [Claude docs: define success criteria and build evaluations](https://platform.claude.com/docs/en/test-and-evaluate/develop-tests)
- [Langfuse docs: evaluation overview](https://langfuse.com/docs/evaluation/overview)
- [eval-dashboards](https://github.com/IcodeNet/eval-dashboards): evaluation artefacts, gate decisions and reports for agent evals
- [Langfuse 101](https://github.com/IcodeNet/langfuse-101): its lessons on evaluations, scores and CI gating

**Next:** Module 4 grades what checks cannot, with a model as the judge.
