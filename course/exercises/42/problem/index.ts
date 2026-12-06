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
  // TODO: true for first/second, second/first and tie/tie; false otherwise.
  throw new Error("Not implemented: isConsistent");
}

/**
 * Asks the judge twice, x first then y first. When both verdicts pick the same answer, that answer wins; when they
 * contradict each other (or one is a tie), the result is a tie and not consistent.
 */
export async function comparePair(judge: PairJudge, question: string, x: string, y: string): Promise<PairResult> {
  // TODO: ask judge(question, x, y), then judge(question, y, x). Not consistent: { winner: "tie", consistent: false }.
  // Consistent: the winner is "x" when the first verdict is "first", "y" when it is "second", otherwise "tie".
  // Always include verdicts: [first verdict, second verdict].
  throw new Error("Not implemented: comparePair");
}

/**
 * consistency: the share of records whose two verdicts agree once the swap is undone.
 * firstSlotRate: of all verdicts that are not ties (two per record), the share that chose the first slot;
 * 0.5 when there are none. An unbiased judge sits near 0.5.
 */
export function positionStats(records: readonly OrderRecord[]): { consistency: number; firstSlotRate: number } {
  // TODO: follow the doc comment above. consistency is 0 when there are no records.
  throw new Error("Not implemented: positionStats");
}

/** Pearson correlation of two equal-length lists of at least two numbers; 0 when either list has no variation. */
export function pearson(xs: readonly number[], ys: readonly number[]): number {
  // TODO: throw "Lists differ in length" or "Need at least two pairs". Otherwise, with means mx and my:
  // r = sum((x - mx)(y - my)) / sqrt(sum((x - mx)^2) x sum((y - my)^2)), or 0 when either sum of squares is 0.
  throw new Error("Not implemented: pearson");
}

/** Correlates answer length (characters) with the judge's score, and flags it when it is above maxCorrelation. */
export function verbosityCheck(items: readonly { answer: string; score: number }[], maxCorrelation: number): { correlation: number; flagged: boolean } {
  // TODO: correlation = pearson(answer lengths, scores); flagged when correlation > maxCorrelation.
  throw new Error("Not implemented: verbosityCheck");
}
