// Pass rates and regression gates: summarise a run, compare it with a baseline, and decide whether it may ship.

export interface CaseResult {
  id: string;
  pass: boolean;
  tags: string[];
}

export interface Rate {
  total: number;
  passed: number;
  passRate: number;
}

export interface Summary extends Rate {
  byTag: Record<string, Rate>;
}

export interface Comparison {
  /** Passed in the baseline, fail in the candidate. */
  regressions: string[];
  /** Failed in the baseline, pass in the candidate. */
  fixes: string[];
  /** Only in the candidate. */
  added: string[];
  /** Only in the baseline. */
  removed: string[];
}

export interface GatePolicy {
  minPassRate: number;
  maxRegressions: number;
  minPassRateByTag?: Record<string, number>;
}

export interface GateDecision {
  decision: "pass" | "fail";
  reasons: string[];
}

const rate = (results: readonly CaseResult[]): Rate => {
  const passed = results.filter((r) => r.pass).length;
  return { total: results.length, passed, passRate: results.length ? passed / results.length : 0 };
};

/** Overall and per-tag totals. A pass rate with no cases is 0. Tags are listed in the order they first appear. */
export function summarise(results: readonly CaseResult[]): Summary {
  // TODO: total, passed and passRate (passed / total, or 0 with no cases) over all results, plus byTag with the
  // same three numbers for the results that carry each tag. List tags in the order they first appear.
  throw new Error("Not implemented: summarise");
}

/** Compares two runs case by case. Each list keeps the order of the run it comes from. */
export function compareRuns(baseline: readonly CaseResult[], candidate: readonly CaseResult[]): Comparison {
  // TODO: regressions and fixes are candidate ids whose baseline result passed (and now fail) or failed (and now
  // pass); added are candidate ids missing from the baseline; removed are baseline ids missing from the candidate.
  throw new Error("Not implemented: compareRuns");
}

/** Rates as text with two decimals, as in the gate's reasons. */
export const fixed = (n: number) => n.toFixed(2);

/**
 * Applies the policy. Reasons, in this order:
 * - "pass rate 0.80 is below 0.90"
 * - "3 regressions (allowed 0): a, b, c"   ("1 regression (allowed 0): a" for one)
 * - 'tag "billing" pass rate 0.50 is below 1.00'   (a tag with no cases counts as 0.00)
 * The decision is "pass" when there are no reasons.
 */
export function gate(summary: Summary, comparison: Comparison, policy: GatePolicy): GateDecision {
  // TODO: collect reasons in the order of the doc comment above, formatting rates with fixed().
  // decision is "fail" when there is any reason, otherwise "pass".
  throw new Error("Not implemented: gate");
}
