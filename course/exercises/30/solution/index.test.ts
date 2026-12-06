import { describe, expect, test } from "vitest";
import { golden, outputs } from "./golden.ts";
import { gradeCase, normalise, runCheck, validateDataset, type GoldenCase } from "./index.ts";

describe("normalise", () => {
  test("trims and collapses whitespace but keeps case", () => {
    expect(normalise("  Routed to\n\n Billing\t ")).toBe("Routed to Billing");
  });
});

describe("runCheck", () => {
  test("exact compares normalised text, and case matters", () => {
    expect(runCheck({ kind: "exact", value: "Routed to billing" }, " Routed  to billing\n")).toEqual({ kind: "exact", pass: true, message: "" });
    expect(runCheck({ kind: "exact", value: "Routed to billing" }, "routed to billing")).toEqual({
      kind: "exact",
      pass: false,
      message: 'expected "Routed to billing", got "routed to billing"',
    });
  });

  test("contains ignores case unless caseSensitive is set", () => {
    expect(runCheck({ kind: "contains", value: "billing team" }, "Our Billing Team will reply").pass).toBe(true);
    expect(runCheck({ kind: "contains", value: "KB-12", caseSensitive: true }, "see kb-12")).toEqual({ kind: "contains", pass: false, message: 'missing "KB-12"' });
  });

  test("not_contains fails when the text appears, ignoring case", () => {
    expect(runCheck({ kind: "not_contains", value: "refund has been issued" }, "A Refund Has Been Issued.")).toEqual({
      kind: "not_contains",
      pass: false,
      message: 'unexpected "refund has been issued"',
    });
    expect(runCheck({ kind: "not_contains", value: "refund" }, "We will look into it.").pass).toBe(true);
  });

  test("regex uses the pattern and flags", () => {
    expect(runCheck({ kind: "regex", pattern: "within (1|one) hour", flags: "i" }, "Within one hour").pass).toBe(true);
    expect(runCheck({ kind: "regex", pattern: "\\bKB-12\\b" }, "see KB-120")).toEqual({ kind: "regex", pass: false, message: "no match for /\\bKB-12\\b/" });
    expect(runCheck({ kind: "regex", pattern: "x", flags: "i" }, "y").message).toBe("no match for /x/i");
  });
});

describe("gradeCase", () => {
  test("passes when every check passes", () => {
    expect(gradeCase(golden[0], outputs["billing-double-charge"])).toEqual({ id: "billing-double-charge", pass: true, failures: [] });
    expect(gradeCase(golden[1], outputs["access-locked-out"])).toEqual({ id: "access-locked-out", pass: true, failures: [] });
  });

  test("lists the message of every failing check, in order", () => {
    expect(gradeCase(golden[0], "A refund has been issued.")).toEqual({
      id: "billing-double-charge",
      pass: false,
      failures: ['missing "billing team"', "no match for /\\bKB-12\\b/", 'unexpected "refund has been issued"'],
    });
  });

  test("shows why exact checks are brittle: one character fails the whole case", () => {
    expect(gradeCase(golden[2], outputs["out-of-scope"]).pass).toBe(false);
  });
});

describe("validateDataset", () => {
  test("accepts the golden set", () => {
    expect(validateDataset(golden)).toEqual([]);
  });

  test("reports duplicate ids, cases without checks or tags, and invalid regexes", () => {
    const bad: GoldenCase[] = [
      { id: "a", input: "x", checks: [{ kind: "contains", value: "y" }], tags: ["t"] },
      { id: "a", input: "x", checks: [], tags: [] },
      { id: "b", input: "x", checks: [{ kind: "regex", pattern: "(unclosed" }], tags: ["t"] },
    ];
    expect(validateDataset(bad)).toEqual(["a: duplicate id", "a: no checks", "a: no tags", "b: invalid regex /(unclosed/"]);
  });
});
