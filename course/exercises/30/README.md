# Golden sets and checks

## Concept

The agent works on the tickets you tried by hand. Will it still work after you change the prompt, swap the model or add a tool? An **eval** answers that with evidence: run the agent on a fixed set of inputs and score every output the same way, every time.

The fixed set is a **golden set** (also called an eval dataset): cases you chose on purpose, each with an input and a definition of a good output. The simplest definitions are **deterministic checks**, small rules a program can apply without judgement:

| Check | Passes when | Good for |
|---|---|---|
| `exact` | The output equals the expected text (after normalising whitespace) | Fixed replies, such as a refusal message |
| `contains` | The output includes a phrase (case ignored by default) | Required facts: "billing team", an article id |
| `not_contains` | The output does not include a phrase | Things the agent must never say: "refund has been issued" |
| `regex` | A pattern matches | Formats: `\bKB-12\b`, "within one hour" or "within 1 hour" |

```text
golden set ──► run agent on each input ──► outputs ──► checks ──► pass / fail per case, with reasons
```

Why it matters: without a golden set, "it seems better" is a feeling. With one, every change gets the same exam, and a failure says which case broke and why.

## Theory

**Choose cases on purpose.** A good golden set covers each category, the known hard cases (the paraphrased billing ticket from step 0.1), the things the agent must refuse, and every bug you have fixed. Tags such as `billing`, `paraphrase` or `refusal` let you report results per slice, which matters in step 3.3. The [Claude docs on building evaluations](https://platform.claude.com/docs/en/test-and-evaluate/develop-tests) recommend writing many automatically gradable cases that reflect the real distribution of tasks, including edge cases.

**Prefer the loosest check that still catches the failure.** `exact` is precise but brittle: the reply "…support questions!" fails a case that ends with a full stop, though nothing is wrong. Model output varies in wording, so most checks should be `contains`, `not_contains` or `regex`, aimed at what matters (the right team, the right article, no false promise). Keep `exact` for text that really must be fixed, and normalise whitespace first so line breaks do not count as failures.

**Negative checks catch harmful output.** "Refund has been issued" is a promise the agent cannot keep, since it has no refund tool. A `not_contains` check turns a policy into a test.

**Failures need reasons.** A case that fails should say *which* check failed and *what* was wrong ("missing \"billing team\""), so the person reading the report can tell a real regression from a check that is too strict.

**Validate the dataset itself.** A golden set is code-like data, and it has bugs: duplicate ids that hide cases, a case with no checks that always passes, a regex that does not compile. `validateDataset` finds them before any run, so a broken dataset cannot pass silently.

**Deterministic checks have limits.** They cannot tell whether a reply is polite, accurate or helpful in general. Module 4 adds a model as a judge for those qualities, and calibrates it against people.

## Check questions

```question
id: exact-brittle
prompt: The expected reply ends with a full stop and the agent's ends with an exclamation mark. An exact check fails. What does that show?
options:
  - The agent has regressed
  - Exact checks are brittle for model output; a contains or regex check on what matters is usually better
  - Whitespace normalisation is broken
answer: Exact checks are brittle for model output; a contains or regex check on what matters is usually better
explanation: >-
  Model wording varies between runs and versions. A check should fail when the reply is wrong, not when it is phrased
  differently.
```

```question
id: negative-check
prompt: The agent has no refund tool. Which check stops it telling customers a refund has been issued?
options:
  - contains "refund"
  - not_contains "refund has been issued"
  - exact "No refund"
answer: not_contains "refund has been issued"
explanation: >-
  The failure to prevent is a specific false promise. A negative check states it directly and fails as soon as the
  agent makes it.
```

```question
id: validate-dataset
prompt: Why can a golden case with no checks be dangerous?
answer: It always passes, so it inflates the pass rate and hides the fact that nothing about that case is being tested.
explanation: >-
  "Every check passed" is true when there are none. Validating the dataset before a run catches this and other data
  bugs such as duplicate ids.
```

```question
id: what-to-include
prompt: Which cases belong in a golden set?
answer: Typical cases from every category, known hard cases such as paraphrases, cases the agent must refuse, and a case for every bug that has been fixed, each tagged so results can be broken down.
explanation: >-
  A set of easy, typical cases scores well and teaches nothing. The hard cases and past bugs are where regressions
  show up first.
```

## Hands-on

Implement in `index.ts`:

- `normalise(text)` trims and collapses whitespace.
- `runCheck(check, output)` applies one check and returns `{ kind, pass, message }`; the doc comment gives every rule and message.
- `gradeCase(goldenCase, output)` returns `{ id, pass, failures }`.
- `validateDataset(cases)` lists duplicate ids, cases with no checks or no tags, and invalid regexes.

`golden.ts` holds three Harbour Analytics cases and one run's outputs. One test shows an exact check failing on punctuation, on purpose.

## Recap and next

You can define what "good" means for each case and grade outputs against it, with reasons. **Next:** grading what the agent *did*, its tool calls, not just what it said.
