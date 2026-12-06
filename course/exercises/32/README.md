# Pass rates and regression gates

## Concept

Steps 3.1 and 3.2 grade one case at a time. To decide whether a change can ship, you need the whole run summarised and compared with the last known-good run, the **baseline**, and a rule that turns those numbers into a yes or no. That rule is a **regression gate**, and it runs in CI on every pull request that touches the agent.

```text
candidate run ──► summarise ──► pass rate 0.80, billing 0.50, urgent 1.00
      │
baseline run ──► compareRuns ──► regressions [b2], fixes [a2], added [d1], removed [o1]
                                   │
                          gate(policy) ──► fail: "1 regression (allowed 0): b2" ──► CI job exits 1
```

Why it matters: an agent change rarely makes everything better or everything worse. It fixes some cases and breaks others. A gate makes the trade-off explicit, so "the pass rate went up" cannot hide "and it broke the urgent-access case".

## Theory

**Pass rate is the headline, not the story.** Pass rate = passed cases / total cases. It is easy to read and easy to fool: a run can gain three fixes and lose one critical case and still look better. That is why the gate looks at more than one number.

**Slice by tag.** A 90% overall pass rate can hide a 50% pass rate on billing. Per-tag rates show where the agent is weak, and the gate can hold critical slices to a higher bar: here every `urgent` and `billing` case must pass.

**Compare case by case.** `compareRuns` lines up the two runs by case id:

| List | Meaning | What to do |
|---|---|---|
| `regressions` | Passed before, fails now | Block or justify each one |
| `fixes` | Failed before, passes now | Evidence the change works |
| `added` | New cases | Not a regression; review them as new coverage |
| `removed` | Cases that disappeared | Check nobody deleted a case to make the run pass |

**Write the policy down.** A gate policy such as `{ minPassRate: 0.75, maxRegressions: 0, minPassRateByTag: { urgent: 1 } }` is a decision the team makes once and reviews like code. Each broken rule gives a reason a person can read in the CI log.

**Small sets are noisy.** With 20 cases, one case is five percentage points. A real model also varies between runs, so a case can flip without any change. Teams respond by growing the set, running flaky cases several times, and judging small changes by regressions rather than by tiny pass-rate moves. The [eval-dashboards](https://github.com/IcodeNet/eval-dashboards) project reports a quality-gate decision alongside run analytics, and its opt-in paired comparison reports `inconclusive` when the evidence does not establish its criterion.

**In CI the gate is an exit code.** A small script runs the eval, writes the report and exits with `1` when the decision is `fail`. The CI system marks the job red and the pull request cannot merge. For example, in GitHub Actions:

```yaml
- name: Eval gate
  run: npm run eval:gate   # exits 1 when the gate fails
```

The baseline is the result file from the main branch, stored as a CI artefact or committed next to the golden set.

## Check questions

```question
id: rate-up-regression
prompt: A change raises the pass rate from 33% to 67%, but one case that passed now fails. With maxRegressions 0, what does the gate say?
options:
  - Pass, because the pass rate went up
  - Fail, because there is a regression, whatever the pass rate does
  - It cannot decide without more cases
answer: Fail, because there is a regression, whatever the pass rate does
explanation: >-
  The gate checks each rule on its own. A regression is a broken promise to a case that passed in the baseline, and the policy
  says none are allowed. The team can fix it, or change the policy on purpose.
```

```question
id: why-tags
prompt: Why hold the urgent tag to a 100% pass rate when the overall bar is 75%?
answer: Because failures there are the most costly (a customer locked out waits in the wrong queue), so the team accepts no failures in that slice even if other slices are allowed some.
explanation: >-
  An overall rate treats every case as equally important. Per-tag rules let the policy reflect business impact.
```

```question
id: removed-cases
prompt: Why does compareRuns report removed cases?
options:
  - Removed cases count as regressions
  - So a reviewer can see that cases disappeared, since deleting a failing case is an easy way to make a run look better
  - Removed cases slow down the run
answer: So a reviewer can see that cases disappeared, since deleting a failing case is an easy way to make a run look better
explanation: >-
  The dataset is part of the test. Changes to it deserve review just like changes to the code.
```

```question
id: noise
prompt: The golden set has 20 cases and the pass rate moves from 85% to 80%. Is that a meaningful drop?
answer: Not on its own. It is one case, and model output varies between runs. Look at which case regressed and why, rerun it, and grow the set before trusting small moves.
explanation: >-
  Small samples make rates jumpy. Case-level comparison tells you what actually changed.
```

## Hands-on

Implement in `index.ts`:

- `summarise(results)` returns `{ total, passed, passRate, byTag }`; a run with no cases has a pass rate of 0.
- `compareRuns(baseline, candidate)` returns `{ regressions, fixes, added, removed }`.
- `gate(summary, comparison, policy)` returns `{ decision, reasons }`, with reasons worded and ordered as in the doc comment.

## Recap and next

You can turn case results into a release decision a CI job can enforce. **Next:** the Module 3 recap.
