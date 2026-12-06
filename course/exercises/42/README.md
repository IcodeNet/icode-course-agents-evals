# Position and verbosity bias

## Concept

A judge can agree with people on average and still be biased in ways that matter. Two biases are described in research on model judges, including Zheng et al. (2023), ["Judging LLM-as-a-Judge with MT-Bench and Chatbot Arena"](https://arxiv.org/abs/2306.05685), and both are easy to test for:

- **Position bias.** Asked "which of these two answers is better?", a judge may favour whichever answer it reads first (or second), whatever the content.
- **Verbosity bias.** A judge may give higher scores to longer answers, even when the extra words add nothing, or make the answer worse for a customer in a hurry.

```text
pairwise:   judge(q, X, Y) ─► "first"  ┐
            judge(q, Y, X) ─► "second" ┴─► both pick X: consistent, X wins
            judge(q, Y, X) ─► "first"  ───► picks Y this time: inconsistent, call it a tie

scores:     length of each answer  ─┐
            judge's score           ┴─► Pearson correlation ─► high? flag verbosity bias
```

Why it matters: Harbour Analytics wants short, specific replies. A judge that rewards padding would push every prompt change toward longer, worse replies, and the eval would call that progress.

## Theory

**Pairwise comparison.** Instead of scoring one answer, a **pairwise** judge compares two: the old prompt's reply and the new one, say. People and models often find "which is better?" easier than "how good is this, from 1 to 4?". It is the natural way to compare two versions of an agent.

**Swap the order to cancel position bias.** Ask twice, once with each answer first. If both verdicts pick the same answer once you undo the swap ("first" then "second"), the preference is about content. If they contradict each other, the judge was following the slot, not the answer, and the honest result is a tie. Every comparison costs two judge calls, which is the price of a result you can trust.

**Measure the bias, too.** Over many comparisons, two numbers describe position bias:

- **Consistency**: the share of pairs whose two verdicts agree once the swap is undone. Low consistency means many verdicts are noise.
- **First-slot rate**: of all non-tie verdicts, the share that chose the first slot. With orders swapped evenly, an unbiased judge sits near 0.5.

**Correlation reveals verbosity bias.** The **Pearson correlation** between answer length and score runs from −1 to 1:

```text
r = Σ (x − x̄)(y − ȳ) / √( Σ (x − x̄)² × Σ (y − ȳ)² )
```

For lengths 1, 2, 3 and scores 1, 3, 2: both means are 2, the top sum is 1, each sum of squares is 2, so r = 1 / √4 = 0.5. Some correlation is natural, since complete answers are a little longer. A strong one on a set where the best answers are short is a warning. When a list has no variation (every score the same), correlation is undefined; this step returns 0.

**Fixing bias.** Tell the judge in the rubric that length is not a criterion, include short excellent answers and long poor ones in the calibration set (step 4.2), and compare answers of similar length where you can. Then measure again: a fix you have not measured is a hope.

## Check questions

```question
id: swap-why
prompt: Why ask a pairwise judge twice with the answers in opposite orders?
options:
  - To double the sample size
  - So a preference that only follows the slot shows up as a contradiction, and only content-based preferences count as wins
  - Because judges cannot read the second answer the first time
answer: So a preference that only follows the slot shows up as a contradiction, and only content-based preferences count as wins
explanation: >-
  A judge with position bias picks "first" both times, which means X once and Y once. Swapping exposes that, and the
  contradiction becomes a tie instead of a false win.
```

```question
id: first-slot-rate
prompt: Over 200 swapped comparisons, a judge picks the first slot in 80% of non-tie verdicts. What does that suggest?
answer: Strong position bias. Since each pair was shown in both orders, a judge following content would pick the first slot about half the time.
explanation: >-
  Swapping makes each answer appear first equally often, so any large departure from 0.5 comes from the slot, not the
  answers.
```

```question
id: verbosity-correlation
prompt: The correlation between answer length and judge score is 0.85 on a set where the best replies are short. What do you do?
options:
  - Nothing; longer answers are more complete
  - Treat it as verbosity bias, tell the judge length is not a criterion, add short excellent and long poor examples to calibration, and measure again
  - Make the agent write longer replies
answer: Treat it as verbosity bias, tell the judge length is not a criterion, add short excellent and long poor examples to calibration, and measure again
explanation: >-
  A strong link between length and score, where length should not matter, means the judge rewards padding. Left alone,
  it steers every change toward longer replies.
```

## Hands-on

Implement in `index.ts`:

- `isConsistent(record)` is true when the two verdicts pick the same answer once the swap is undone.
- `comparePair(judge, question, x, y)` asks in both orders and returns `{ winner, consistent, verdicts }`.
- `positionStats(records)` returns `{ consistency, firstSlotRate }`.
- `pearson(xs, ys)` computes the correlation; `verbosityCheck(items, maxCorrelation)` applies it to answer length and score.

## Recap and next

You can detect, and partly cancel, the two most common judge biases. **Next:** the Module 4 recap.
