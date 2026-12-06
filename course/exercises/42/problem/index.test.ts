import { describe, expect, test } from "vitest";
import { comparePair, isConsistent, pearson, positionStats, verbosityCheck, type PairJudge, type PairVerdict } from "./index.ts";

const short = "Billing will check the double charge today.";
const long = "Thank you so much for reaching out to us today! We truly value you as a customer. " + short + " We hope this helps!";

/** A judge that prefers whichever answer it is shown first: pure position bias. */
const firstSlotJudge: PairJudge = async () => "first";
/** A judge that always prefers the short answer, wherever it is shown. */
const fairJudge: PairJudge = async (_q, a, b) => (a === short ? "first" : b === short ? "second" : "tie");

describe("isConsistent", () => {
  test("undoes the swap before comparing", () => {
    expect(isConsistent({ firstOrder: "first", swappedOrder: "second" })).toBe(true);
    expect(isConsistent({ firstOrder: "second", swappedOrder: "first" })).toBe(true);
    expect(isConsistent({ firstOrder: "tie", swappedOrder: "tie" })).toBe(true);
    expect(isConsistent({ firstOrder: "first", swappedOrder: "first" })).toBe(false);
    expect(isConsistent({ firstOrder: "first", swappedOrder: "tie" })).toBe(false);
  });
});

describe("comparePair", () => {
  test("asks in both orders and reports a consistent winner", async () => {
    const calls: string[][] = [];
    const judge: PairJudge = async (q, a, b) => (calls.push([q, a, b]), fairJudge(q, a, b));
    expect(await comparePair(judge, "Charged twice?", short, long)).toEqual({ winner: "x", consistent: true, verdicts: ["first", "second"] });
    expect(calls).toEqual([
      ["Charged twice?", short, long],
      ["Charged twice?", long, short],
    ]);
    expect(await comparePair(fairJudge, "Charged twice?", long, short)).toEqual({ winner: "y", consistent: true, verdicts: ["second", "first"] });
  });

  test("turns contradictory verdicts into an inconsistent tie", async () => {
    expect(await comparePair(firstSlotJudge, "q", short, long)).toEqual({ winner: "tie", consistent: false, verdicts: ["first", "first"] });
  });

  test("a tie in both orders is a consistent tie", async () => {
    expect(await comparePair(async () => "tie", "q", "a", "b")).toEqual({ winner: "tie", consistent: true, verdicts: ["tie", "tie"] });
  });
});

describe("positionStats", () => {
  const rec = (firstOrder: PairVerdict, swappedOrder: PairVerdict) => ({ firstOrder, swappedOrder });

  test("a fair judge is consistent and picks each slot about equally", () => {
    expect(positionStats([rec("first", "second"), rec("second", "first"), rec("first", "second"), rec("second", "first")])).toEqual({
      consistency: 1,
      firstSlotRate: 0.5,
    });
  });

  test("a position-biased judge is inconsistent and favours the first slot", () => {
    expect(positionStats([rec("first", "first"), rec("first", "first"), rec("first", "second"), rec("second", "first")])).toEqual({
      consistency: 0.5,
      firstSlotRate: 0.75,
    });
  });

  test("ties are left out of the first-slot rate", () => {
    expect(positionStats([rec("tie", "tie"), rec("first", "tie")])).toEqual({ consistency: 0.5, firstSlotRate: 1 });
    expect(positionStats([rec("tie", "tie")]).firstSlotRate).toBe(0.5);
  });
});

describe("pearson", () => {
  test("is 1 for a perfect positive line and -1 for a perfect negative one", () => {
    expect(pearson([1, 2, 3, 4], [2, 4, 6, 8])).toBeCloseTo(1, 10);
    expect(pearson([1, 2, 3, 4], [8, 6, 4, 2])).toBeCloseTo(-1, 10);
  });

  test("matches a hand calculation", () => {
    // both means are 2: sxy = 1, sxx = 2, syy = 2, so r = 1 / sqrt(2 x 2) = 0.5
    expect(pearson([1, 2, 3], [1, 3, 2])).toBeCloseTo(0.5, 10);
  });

  test("is 0 when a list has no variation", () => {
    expect(pearson([1, 2, 3], [4, 4, 4])).toBe(0);
  });

  test("refuses lists it cannot correlate", () => {
    expect(() => pearson([1, 2], [1])).toThrow("Lists differ in length");
    expect(() => pearson([1], [1])).toThrow("Need at least two pairs");
  });
});

describe("verbosityCheck", () => {
  test("flags a judge whose scores rise with answer length", () => {
    const items = [
      { answer: short, score: 2 },
      { answer: short + " Thanks!", score: 3 },
      { answer: long, score: 4 },
    ];
    const result = verbosityCheck(items, 0.5);
    expect(result.flagged).toBe(true);
    expect(result.correlation).toBeGreaterThan(0.8);
  });

  test("does not flag a judge whose scores ignore length", () => {
    const items = [
      { answer: short, score: 4 },
      { answer: long, score: 4 },
      { answer: "Wrong team.", score: 1 },
      { answer: long + " Your ticket has gone to the access team, who will reset your password.", score: 1 },
    ];
    expect(verbosityCheck(items, 0.5)).toEqual({ correlation: expect.any(Number), flagged: false });
  });
});
