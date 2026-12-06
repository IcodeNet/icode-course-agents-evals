# Calibration and agreement

## Concept

A judge's grades are only useful if they match what a careful person would say. **Calibration** checks that before you rely on the judge: a person labels a sample of outputs (pass or fail), the judge labels the same outputs, and you measure how well the two agree.

```text
40 sampled replies ──► support lead labels them ──┐
                  └──► judge labels them ─────────┴──► confusion matrix, agreement, Cohen's kappa
                                                        │
                                       kappa ≥ bar? ──► use the judge   │   no ──► fix the rubric, review disagreements
```

Why it matters: a judge that quietly disagrees with your experts turns every eval into a confident wrong answer. Calibration is the evidence that the judge measures what you think it measures, and it has to be repeated whenever the rubric, the judge model or the kind of traffic changes.

## Theory

**Start with the confusion matrix.** Count every combination of human label and judge label:

|  | judge: pass | judge: fail |
|---|---|---|
| **human: pass** | 6 | 1 |
| **human: fail** | 1 | 2 |

The diagonal is agreement. Off the diagonal are the two kinds of mistake: the judge failing a good reply (too harsh) and, more dangerous for a quality gate, the judge passing a bad one (too lenient).

**Raw agreement flatters lazy judges.** Agreement is the share of items on the diagonal: 8 of 10 here. But if 70% of replies are good, a judge that passes *everything* agrees 70% of the time while telling you nothing.

**Cohen's kappa corrects for chance.** Kappa compares observed agreement *po* with the agreement *pe* you would expect if both raters labelled at random with their own label frequencies:

```text
pe    = Σ over labels  (share of human using the label) × (share of judge using the label)
kappa = (po − pe) / (1 − pe)
```

For the table above: both rate 70% pass, so *pe* = 0.7 × 0.7 + 0.3 × 0.3 = 0.58, and kappa = (0.80 − 0.58) / 0.42 ≈ 0.52. The pass-everything judge gets kappa 0: no better than chance. Kappa is 1 for perfect agreement and negative when raters disagree more than chance would predict.

**Set the bar before you look.** Teams pick a minimum kappa (and a minimum number of labelled items) in advance, so the bar is not moved to fit the result. A widely cited scale from Landis and Koch (1977, "The measurement of observer agreement for categorical data", *Biometrics* 33(1)) calls 0.61 to 0.80 substantial agreement and 0.81 to 1.00 almost perfect, but such bands are conventions, not laws. Choose a bar for your risk. The [eval-dashboards](https://github.com/IcodeNet/eval-dashboards) project shows calibration kappa and category agreement next to raw agreement and paired counts, and its optional `minJudgeKappa` bar turns kappa into a gate.

**Disagreements are the useful part.** The list of items where the judge and the person differ is where you learn. Often the rubric is ambiguous, and the person and the judge are both right by different readings. Fix the anchors, relabel, and measure again.

**Sample honestly.** Calibrate on items like the ones the judge will grade, including hard cases, and keep the person from seeing the judge's label first, so they do not simply agree with it.

## Check questions

```question
id: lazy-judge
prompt: 70% of replies are good. A judge passes every reply. What are its raw agreement and kappa?
options:
  - Agreement 0.7, kappa 0.7
  - Agreement 0.7, kappa 0
  - Agreement 1.0, kappa 1.0
answer: Agreement 0.7, kappa 0
explanation: >-
  It agrees on every good reply by always saying pass, which chance alone predicts. Kappa removes that chance agreement
  and shows the judge adds no information.
```

```question
id: lenient-worse
prompt: For a quality gate, which judge mistake is more dangerous, failing a good reply or passing a bad one?
answer: Passing a bad reply. It lets a regression through the gate unseen, while failing a good reply is noisy but gets looked at.
explanation: >-
  The two cells off the diagonal have different costs. Read the confusion matrix, not just one summary number.
```

```question
id: when-recalibrate
prompt: When should the judge be calibrated again?
options:
  - Never; once is enough
  - Whenever the rubric, the judge model or the kind of traffic it grades changes
  - Only when the pass rate drops
answer: Whenever the rubric, the judge model or the kind of traffic it grades changes
explanation: >-
  Each of those changes what the judge's scores mean. A pass-rate drop could just as well be the judge changing as the
  agent getting worse.
```

```question
id: disagreement-use
prompt: What should you do with the items where the judge and the person disagree?
answer: Read them. They show where the rubric is ambiguous or the judge is wrong, so you can fix the anchors or the prompt, relabel and measure again.
explanation: >-
  Kappa says how much the judge disagrees; the disagreements say why.
```

## Hands-on

Implement in `index.ts`:

- `percentAgreement(a, b)`: the share of matching labels; refuses lists of different lengths or no labels.
- `confusionMatrix(human, judge, labels)`: counts as `matrix[human][judge]`.
- `cohensKappa(a, b)`: kappa as defined above, and, when *pe* is 1 (both raters always give the same single label), 1 by convention, because kappa is undefined there (0/0).
- `calibrationReport(items, minKappa)`: `{ n, agreement, kappa, disagreements, calibrated }`.

## Recap and next

You can show, with a number that corrects for chance, whether the judge agrees with people. **Next:** two biases that fool judges even when they agree on average: position and verbosity.
