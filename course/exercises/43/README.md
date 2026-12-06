# Recap: what we learned

Module 4 adds a model as the judge for qualities checks cannot measure, and makes its grades trustworthy: a rubric with anchors and a hardened prompt, calibration against people with a chance-corrected agreement score, and tests for position and verbosity bias.

There is no hands-on in this step. `notes.md` is yours to fill in.

## What each step solved

### 4.1 · Rubrics and judge prompts

- **The problem.** "Is this a good reply?" needs judgement, and an unstructured judge gives vague, unparseable or manipulable grades.
- **Our approach.** A rubric with criteria and an anchored 1–4 scale, a prompt that tags and escapes the item and asks for reasoning then a score in JSON, strict parsing, and retries that fail loudly.
- **In production?** Yes. Teams version the rubric and judge prompt like code, log every verdict with its reasoning, use a judge model that is not the agent's own model where possible, and track judge cost.

### 4.2 · Calibration and agreement

- **The problem.** A judge can disagree with your experts, and raw agreement flatters a judge that always says pass.
- **Our approach.** Human labels on a sample, a confusion matrix, raw agreement and Cohen's kappa against a bar set in advance, and the list of disagreements to review.
- **In production?** Yes. Teams recalibrate when the rubric, judge model or traffic changes, use more than one human rater (and measure their agreement too), and keep the labelled set growing.

### 4.3 · Position and verbosity bias

- **The problem.** Judges can prefer a slot or a longer answer regardless of quality.
- **Our approach.** Pairwise comparisons in both orders, with contradictions as ties; consistency and first-slot rate; and the correlation between length and score.
- **In production?** Yes. Teams also check for self-preference (a judge favouring output from its own model family), and keep a few bias probes, such as padded versions of good answers, in the calibration set.

## Check questions

```question
id: recap-judge-trust
prompt: Put these in the order you would do them before trusting a new judge in a CI gate. Write a rubric with anchors; calibrate against human labels; check for position and verbosity bias; enable the gate.
answer: Write the rubric, calibrate against human labels, check for bias, then enable the gate.
explanation: >-
  The rubric defines what is measured, calibration shows the judge measures it the way people do, and the bias checks
  catch systematic errors calibration can miss. Only then should the judge block a release.
```

```question
id: recap-kappa-vs-agreement
prompt: Why report Cohen's kappa alongside raw agreement?
options:
  - Kappa is always higher, which looks better
  - Kappa corrects for the agreement expected by chance, so a judge that always gives the common label is not mistaken for a good one
  - Raw agreement cannot be computed for pass and fail labels
answer: Kappa corrects for the agreement expected by chance, so a judge that always gives the common label is not mistaken for a good one
explanation: >-
  When most items share one label, raw agreement is high for a lazy judge. Kappa shows how much better than chance the
  judge really is.
```

```question
id: recap-judge-limits
prompt: When should you use a deterministic check instead of a judge?
answer: Whenever the requirement can be stated as a rule, such as a required phrase, a forbidden promise, a format or a tool call, because a check is free, instant and has no judge bias. Use a judge only for qualities that need judgement.
explanation: >-
  Judges cost money and need calibration. Checks are the default; judges fill the gaps.
```

## Further reading

- Zheng et al. (2023), [Judging LLM-as-a-Judge with MT-Bench and Chatbot Arena](https://arxiv.org/abs/2306.05685): position, verbosity and self-enhancement bias in model judges
- [Langfuse docs: LLM-as-a-judge](https://langfuse.com/docs/evaluation/evaluation-methods/llm-as-a-judge)
- [Claude docs: define success criteria and build evaluations](https://platform.claude.com/docs/en/test-and-evaluate/develop-tests), including model-based grading
- [eval-dashboards](https://github.com/IcodeNet/eval-dashboards): reports calibration kappa, category agreement and paired counts, and gates on kappa when the optional `minJudgeKappa` bar is set
- [Langfuse 101](https://github.com/IcodeNet/langfuse-101): its lessons on rubrics, scores and evaluation

**Next:** Module 5 records what the agent did as traces and turns them into a report.
