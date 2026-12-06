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
  return text.replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
}

/** "850 ms" below one second, otherwise seconds with one decimal: "2.5 s". */
export function formatDuration(ms: number): string {
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`;
}

/** Dollars with four decimals below one cent ("$0.0039"), otherwise two ("$12.50"). */
export function formatUsd(amount: number): string {
  return amount < 0.01 ? `$${amount.toFixed(4)}` : `$${amount.toFixed(2)}`;
}

const percent = (rate: number) => `${(rate * 100).toFixed(1)}%`;

/** Renders the report. The exact layout is in the tests. */
export function renderReport(input: ReportInput): string {
  const { summary, gate, cost } = input;
  const lines = [`# Eval report: ${input.run}`, "", `Date: ${input.date}`, "", `**Gate: ${gate.decision.toUpperCase()}**`];
  for (const reason of gate.reasons) lines.push(`- ${reason}`);
  lines.push(
    "",
    "## Summary",
    "",
    "| Metric | Value |",
    "|---|---|",
    `| Cases | ${summary.passed} / ${summary.total} passed (${percent(summary.passRate)}) |`,
    `| Cost per trace | ${formatUsd(cost.costPerTrace)} |`,
    `| Total cost | ${formatUsd(cost.totalCostUsd)} |`,
    `| Latency p50 / p95 | ${formatDuration(input.latencyMs.p50)} / ${formatDuration(input.latencyMs.p95)} |`,
  );
  if (cost.unpricedGenerations > 0) {
    const n = cost.unpricedGenerations;
    lines.push("", `> ${n} ${n === 1 ? "generation" : "generations"} could not be priced; costs are understated.`);
  }
  lines.push("", "## By tag", "", "| Tag | Passed | Pass rate |", "|---|---|---|");
  for (const [tag, rate] of Object.entries(summary.byTag)) lines.push(`| ${escapeCell(tag)} | ${rate.passed} / ${rate.total} | ${percent(rate.passRate)} |`);
  lines.push("", "## Failing cases", "");
  if (input.failures.length === 0) lines.push("None.");
  else {
    lines.push("| Case | Reasons |", "|---|---|");
    for (const f of input.failures) lines.push(`| ${escapeCell(f.id)} | ${escapeCell(f.reasons.join("; "))} |`);
  }
  return lines.join("\n") + "\n";
}
