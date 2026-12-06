import { describe, expect, test } from "vitest";
import { calibrationReport, cohensKappa, confusionMatrix, percentAgreement, type LabelledItem } from "./index.ts";

// Ten Harbour Analytics replies, labelled by a support lead and by the judge.
const human = ["pass", "pass", "pass", "pass", "fail", "fail", "pass", "fail", "pass", "pass"];
const judge = ["pass", "pass", "pass", "fail", "fail", "pass", "pass", "fail", "pass", "pass"];
const items: LabelledItem[] = human.map((h, i) => ({ id: `r${i + 1}`, human: h, judge: judge[i] }));

describe("percentAgreement", () => {
  test("is the share of matching labels", () => {
    expect(percentAgreement(human, judge)).toBe(0.8);
  });

  test("refuses lists of different lengths, or no labels", () => {
    expect(() => percentAgreement(["pass"], ["pass", "fail"])).toThrow("Label lists differ in length");
    expect(() => percentAgreement([], [])).toThrow("No labels");
  });
});

describe("confusionMatrix", () => {
  test("counts each human label against each judge label", () => {
    expect(confusionMatrix(human, judge, ["pass", "fail"])).toEqual({
      pass: { pass: 6, fail: 1 },
      fail: { pass: 1, fail: 2 },
    });
  });
});

describe("cohensKappa", () => {
  test("corrects agreement for chance", () => {
    // po = 0.8; both rate 70% pass, so pe = 0.7 x 0.7 + 0.3 x 0.3 = 0.58; kappa = 0.22 / 0.42
    expect(cohensKappa(human, judge)).toBeCloseTo(0.5238, 4);
  });

  test("is 0 for a judge that passes everything, though raw agreement looks good", () => {
    const lazy = human.map(() => "pass");
    expect(percentAgreement(human, lazy)).toBe(0.7);
    expect(cohensKappa(human, lazy)).toBeCloseTo(0, 10);
  });

  test("is 1 for perfect agreement and negative for systematic disagreement", () => {
    expect(cohensKappa(human, human)).toBe(1);
    expect(cohensKappa(["pass", "fail", "pass", "fail"], ["fail", "pass", "fail", "pass"])).toBe(-1);
  });

  test("is 1 when both raters give the same single label to everything", () => {
    expect(cohensKappa(["pass", "pass"], ["pass", "pass"])).toBe(1);
  });

  test("works with more than two labels", () => {
    const a = ["good", "ok", "bad", "good", "ok", "bad"];
    const b = ["good", "ok", "ok", "good", "bad", "bad"];
    // po = 4/6; each label has share 1/3 for both, so pe = 3 x (1/3 x 1/3) = 1/3; kappa = (2/3 - 1/3) / (2/3) = 0.5
    expect(cohensKappa(a, b)).toBeCloseTo(0.5, 10);
  });
});

describe("calibrationReport", () => {
  test("reports agreement, kappa and the items to review", () => {
    const report = calibrationReport(items, 0.6);
    expect(report).toMatchObject({ n: 10, agreement: 0.8, disagreements: ["r4", "r6"], calibrated: false });
    expect(report.kappa).toBeCloseTo(0.5238, 4);
  });

  test("is calibrated when kappa reaches the bar", () => {
    expect(calibrationReport(items, 0.5).calibrated).toBe(true);
  });
});
