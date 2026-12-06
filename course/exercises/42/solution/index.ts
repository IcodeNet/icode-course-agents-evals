// Judge bias: position bias in pairwise comparisons, and verbosity bias in scores.

export type PairVerdict = "first" | "second" | "tie";

/** A pairwise judge: shown a question and two answers, it says which is better. */
export type PairJudge = (question: string, first: string, second: string) => Promise<PairVerdict>;

export interface PairResult {
  winner: "x" | "y" | "tie";
  consistent: boolean;
  /** The judge's raw verdicts: [x shown first, y shown first]. */
  verdicts: [PairVerdict, PairVerdict];
}

export interface OrderRecord {
  firstOrder: PairVerdict;
  swappedOrder: PairVerdict;
}

/** True when the two verdicts pick the same answer once the swap is undone (first then second, or tie and tie). */
export function isConsistent(record: OrderRecord): boolean {
  const { firstOrder: a, swappedOrder: b } = record;
  return (a === "first" && b === "second") || (a === "second" && b === "first") || (a === "tie" && b === "tie");
}

/**
 * Asks the judge twice, x first then y first. When both verdicts pick the same answer, that answer wins; when they
 * contradict each other (or one is a tie), the result is a tie and not consistent.
 */
export async function comparePair(judge: PairJudge, question: string, x: string, y: string): Promise<PairResult> {
  const a = await judge(question, x, y);
  const b = await judge(question, y, x);
  const verdicts: [PairVerdict, PairVerdict] = [a, b];
  if (!isConsistent({ firstOrder: a, swappedOrder: b })) return { winner: "tie", consistent: false, verdicts };
  return { winner: a === "first" ? "x" : a === "second" ? "y" : "tie", consistent: true, verdicts };
}

/**
 * consistency: the share of records whose two verdicts agree once the swap is undone.
 * firstSlotRate: of all verdicts that are not ties (two per record), the share that chose the first slot;
 * 0.5 when there are none. An unbiased judge sits near 0.5.
 */
export function positionStats(records: readonly OrderRecord[]): { consistency: number; firstSlotRate: number } {
  const verdicts = records.flatMap((r) => [r.firstOrder, r.swappedOrder]).filter((v) => v !== "tie");
  return {
    consistency: records.length ? records.filter(isConsistent).length / records.length : 0,
    firstSlotRate: verdicts.length ? verdicts.filter((v) => v === "first").length / verdicts.length : 0.5,
  };
}

/** Pearson correlation of two equal-length lists of at least two numbers; 0 when either list has no variation. */
export function pearson(xs: readonly number[], ys: readonly number[]): number {
  if (xs.length !== ys.length) throw new Error("Lists differ in length");
  if (xs.length < 2) throw new Error("Need at least two pairs");
  const mean = (v: readonly number[]) => v.reduce((s, n) => s + n, 0) / v.length;
  const mx = mean(xs);
  const my = mean(ys);
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < xs.length; i++) {
    sxy += (xs[i] - mx) * (ys[i] - my);
    sxx += (xs[i] - mx) ** 2;
    syy += (ys[i] - my) ** 2;
  }
  if (sxx === 0 || syy === 0) return 0;
  return sxy / Math.sqrt(sxx * syy);
}

/** Correlates answer length (characters) with the judge's score, and flags it when it is above maxCorrelation. */
export function verbosityCheck(items: readonly { answer: string; score: number }[], maxCorrelation: number): { correlation: number; flagged: boolean } {
  const correlation = pearson(
    items.map((i) => i.answer.length),
    items.map((i) => i.score),
  );
  return { correlation, flagged: correlation > maxCorrelation };
}
