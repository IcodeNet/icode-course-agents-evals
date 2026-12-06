// A small eval report: quality, the gate decision, cost and latency in one Markdown page a reviewer can read.

export interface Rate {
  total: number;
  passed: number;
  passRate: number;
}

export interface ReportInput {
  run: string;
  date: string;
  summary: Rate & { byTag: Record<string, Rate> };
  gate: { decision: "pass" | "fail"; reasons: string[] };
  failures: { id: string; reasons: string[] }[];
  cost: { totalCostUsd: number; costPerTrace: number; unpricedGenerations: number };
  latencyMs: { p50: number; p95: number };
}

/** Makes text safe inside a Markdown table cell: "|" becomes "\|" and each line break becomes a space. */
export function escapeCell(text: string): string {
  // TODO: replace | with \| and each line break (\n or \r\n) with a space.
  throw new Error("Not implemented: escapeCell");
}

/** "850 ms" below one second, otherwise seconds with one decimal: "2.5 s". */
export function formatDuration(ms: number): string {
  // TODO: below 1000, the rounded number and " ms"; otherwise seconds with toFixed(1) and " s".
  throw new Error("Not implemented: formatDuration");
}

/** Dollars with four decimals below one cent ("$0.0039"), otherwise two ("$12.50"). */
export function formatUsd(amount: number): string {
  // TODO: "$" then toFixed(4) below 0.01, otherwise toFixed(2).
  throw new Error("Not implemented: formatUsd");
}

const percent = (rate: number) => `${(rate * 100).toFixed(1)}%`;

/** Renders the report. The exact layout is in the tests. */
export function renderReport(input: ReportInput): string {
  // TODO: build the lines shown in the first renderReport test, join them with "\n" and end with one "\n".
  // - the gate line is **Gate: PASS** or **Gate: FAIL**, followed by one "- <reason>" line per reason;
  // - the pricing note appears only when unpricedGenerations > 0 ("generation" for 1, "generations" otherwise);
  // - pass rates are percentages with one decimal; use percent(), formatUsd() and formatDuration();
  // - with no failures the last section is "None." instead of a table; escape every table cell you fill from data.
  throw new Error("Not implemented: renderReport");
}
