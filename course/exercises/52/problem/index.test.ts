import { describe, expect, test } from "vitest";
import { escapeCell, formatDuration, formatUsd, renderReport, type ReportInput } from "./index.ts";

const input: ReportInput = {
  run: "prompt-v7 vs main",
  date: "2026-03-02",
  summary: {
    total: 5,
    passed: 4,
    passRate: 0.8,
    byTag: {
      billing: { total: 2, passed: 1, passRate: 0.5 },
      access: { total: 2, passed: 2, passRate: 1 },
      data: { total: 1, passed: 1, passRate: 1 },
    },
  },
  gate: { decision: "fail", reasons: ["1 regressions (allowed 0): b2", 'tag "billing" pass rate 0.50 is below 1.00'] },
  failures: [{ id: "b2", reasons: ['missing "billing team"', "no match for /\\bKB-12\\b/"] }],
  cost: { totalCostUsd: 0.019473, costPerTrace: 0.0038946, unpricedGenerations: 1 },
  latencyMs: { p50: 2500, p95: 8000 },
};

describe("formatting helpers", () => {
  test("escapeCell protects table cells", () => {
    expect(escapeCell("a | b\nc")).toBe("a \\| b c");
    expect(escapeCell("line\r\nbreak")).toBe("line break");
  });

  test("formatDuration uses ms below a second and seconds above", () => {
    expect(formatDuration(850)).toBe("850 ms");
    expect(formatDuration(999.6)).toBe("1000 ms");
    expect(formatDuration(1000)).toBe("1.0 s");
    expect(formatDuration(2500)).toBe("2.5 s");
  });

  test("formatUsd shows four decimals below a cent and two above", () => {
    expect(formatUsd(0.0038946)).toBe("$0.0039");
    expect(formatUsd(0.019473)).toBe("$0.02");
    expect(formatUsd(12.5)).toBe("$12.50");
    expect(formatUsd(0)).toBe("$0.0000");
  });
});

describe("renderReport", () => {
  test("renders the whole report", () => {
    expect(renderReport(input)).toBe(
      [
        "# Eval report: prompt-v7 vs main",
        "",
        "Date: 2026-03-02",
        "",
        "**Gate: FAIL**",
        "- 1 regressions (allowed 0): b2",
        '- tag "billing" pass rate 0.50 is below 1.00',
        "",
        "## Summary",
        "",
        "| Metric | Value |",
        "|---|---|",
        "| Cases | 4 / 5 passed (80.0%) |",
        "| Cost per trace | $0.0039 |",
        "| Total cost | $0.02 |",
        "| Latency p50 / p95 | 2.5 s / 8.0 s |",
        "",
        "> 1 generation could not be priced; costs are understated.",
        "",
        "## By tag",
        "",
        "| Tag | Passed | Pass rate |",
        "|---|---|---|",
        "| billing | 1 / 2 | 50.0% |",
        "| access | 2 / 2 | 100.0% |",
        "| data | 1 / 1 | 100.0% |",
        "",
        "## Failing cases",
        "",
        "| Case | Reasons |",
        "|---|---|",
        '| b2 | missing "billing team"; no match for /\\bKB-12\\b/ |',
        "",
      ].join("\n"),
    );
  });

  test("a passing run has no reason lines, no pricing note and no failing cases", () => {
    const report = renderReport({
      ...input,
      gate: { decision: "pass", reasons: [] },
      failures: [],
      cost: { ...input.cost, unpricedGenerations: 0 },
    });
    expect(report).toContain("**Gate: PASS**\n\n## Summary");
    expect(report).not.toContain("could not be priced");
    expect(report.endsWith("## Failing cases\n\nNone.\n")).toBe(true);
  });

  test("uses the plural for several unpriced generations", () => {
    expect(renderReport({ ...input, cost: { ...input.cost, unpricedGenerations: 3 } })).toContain("> 3 generations could not be priced; costs are understated.");
  });

  test("escapes table cells so a reason cannot break the table", () => {
    const report = renderReport({ ...input, failures: [{ id: "x|1", reasons: ["a | b", "two\nlines"] }] });
    expect(report).toContain("| x\\|1 | a \\| b; two lines |");
  });
});
