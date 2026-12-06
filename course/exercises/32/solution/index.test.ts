import { describe, expect, test } from "vitest";
import { compareRuns, gate, summarise, type CaseResult, type GatePolicy } from "./index.ts";

const r = (id: string, pass: boolean, ...tags: string[]): CaseResult => ({ id, pass, tags });

const baseline = [r("b1", true, "billing"), r("b2", true, "billing"), r("a1", true, "access", "urgent"), r("a2", false, "access"), r("o1", true, "other")];
const candidate = [r("b1", true, "billing"), r("b2", false, "billing"), r("a1", true, "access", "urgent"), r("a2", true, "access"), r("d1", true, "data")];

describe("summarise", () => {
  test("counts overall and per tag, with tags in first-seen order", () => {
    const summary = summarise(candidate);
    expect(summary).toMatchObject({ total: 5, passed: 4, passRate: 0.8 });
    expect(Object.keys(summary.byTag)).toEqual(["billing", "access", "urgent", "data"]);
    expect(summary.byTag.billing).toEqual({ total: 2, passed: 1, passRate: 0.5 });
    expect(summary.byTag.urgent).toEqual({ total: 1, passed: 1, passRate: 1 });
  });

  test("a run with no cases has a pass rate of 0, not NaN", () => {
    expect(summarise([])).toEqual({ total: 0, passed: 0, passRate: 0, byTag: {} });
  });
});

describe("compareRuns", () => {
  test("finds regressions, fixes, added and removed cases", () => {
    expect(compareRuns(baseline, candidate)).toEqual({ regressions: ["b2"], fixes: ["a2"], added: ["d1"], removed: ["o1"] });
  });

  test("identical runs have no differences", () => {
    expect(compareRuns(baseline, baseline)).toEqual({ regressions: [], fixes: [], added: [], removed: [] });
  });
});

describe("gate", () => {
  const policy: GatePolicy = { minPassRate: 0.75, maxRegressions: 0, minPassRateByTag: { billing: 1, urgent: 1 } };

  test("passes when every rule holds", () => {
    expect(gate(summarise(baseline), compareRuns(baseline, baseline), { minPassRate: 0.75, maxRegressions: 0 })).toEqual({ decision: "pass", reasons: [] });
  });

  test("fails with one reason per broken rule, in order", () => {
    expect(gate(summarise(candidate), compareRuns(baseline, candidate), { ...policy, minPassRate: 0.9 })).toEqual({
      decision: "fail",
      reasons: ["pass rate 0.80 is below 0.90", "1 regressions (allowed 0): b2", 'tag "billing" pass rate 0.50 is below 1.00'],
    });
  });

  test("a regression fails the gate even when the overall pass rate goes up", () => {
    const before = [r("x", true, "t"), r("y", false, "t"), r("z", false, "t")];
    const after = [r("x", false, "t"), r("y", true, "t"), r("z", true, "t")];
    const decision = gate(summarise(after), compareRuns(before, after), { minPassRate: 0.5, maxRegressions: 0 });
    expect(summarise(after).passRate).toBeGreaterThan(summarise(before).passRate);
    expect(decision).toEqual({ decision: "fail", reasons: ["1 regressions (allowed 0): x"] });
  });

  test("a tag the run has no cases for counts as 0", () => {
    expect(gate(summarise(candidate), compareRuns(candidate, candidate), { minPassRate: 0, maxRegressions: 0, minPassRateByTag: { refusal: 1 } })).toEqual({
      decision: "fail",
      reasons: ['tag "refusal" pass rate 0.00 is below 1.00'],
    });
  });
});
