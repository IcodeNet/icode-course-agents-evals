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
  const tags = [...new Set(results.flatMap((r) => r.tags))];
  return { ...rate(results), byTag: Object.fromEntries(tags.map((tag) => [tag, rate(results.filter((r) => r.tags.includes(tag)))])) };
}

/** Compares two runs case by case. Each list keeps the order of the run it comes from. */
export function compareRuns(baseline: readonly CaseResult[], candidate: readonly CaseResult[]): Comparison {
  const before = new Map(baseline.map((r) => [r.id, r.pass]));
  const after = new Set(candidate.map((r) => r.id));
  return {
    regressions: candidate.filter((r) => before.get(r.id) === true && !r.pass).map((r) => r.id),
    fixes: candidate.filter((r) => before.get(r.id) === false && r.pass).map((r) => r.id),
    added: candidate.filter((r) => !before.has(r.id)).map((r) => r.id),
    removed: baseline.filter((r) => !after.has(r.id)).map((r) => r.id),
  };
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
  const reasons: string[] = [];
  if (summary.passRate < policy.minPassRate) reasons.push(`pass rate ${fixed(summary.passRate)} is below ${fixed(policy.minPassRate)}`);
  if (comparison.regressions.length > policy.maxRegressions)
    reasons.push(`${comparison.regressions.length} ${comparison.regressions.length === 1 ? "regression" : "regressions"} (allowed ${policy.maxRegressions}): ${comparison.regressions.join(", ")}`);
  for (const [tag, min] of Object.entries(policy.minPassRateByTag ?? {})) {
    const actual = summary.byTag[tag]?.passRate ?? 0;
    if (actual < min) reasons.push(`tag "${tag}" pass rate ${fixed(actual)} is below ${fixed(min)}`);
  }
  return { decision: reasons.length ? "fail" : "pass", reasons };
}
