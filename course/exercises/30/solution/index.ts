// Golden sets and deterministic checks: exact, contains, not_contains and regex, graded per case.

export type Check =
  | { kind: "exact"; value: string }
  | { kind: "contains"; value: string; caseSensitive?: boolean }
  | { kind: "not_contains"; value: string }
  | { kind: "regex"; pattern: string; flags?: string };

export interface GoldenCase {
  id: string;
  input: string;
  checks: Check[];
  tags: string[];
}

export interface CheckResult {
  kind: Check["kind"];
  pass: boolean;
  /** Empty when the check passes; otherwise says what was wrong. */
  message: string;
}

export interface CaseGrade {
  id: string;
  pass: boolean;
  failures: string[];
}

/** Trims the text and collapses every run of whitespace to one space. */
export function normalise(text: string): string {
  return text.trim().replace(/\s+/g, " ");
}

/**
 * Runs one check against an output.
 * - exact: equal after normalise on both sides (case matters). Fails with: expected "<value>", got "<output>"
 * - contains: the value appears, ignoring case unless caseSensitive. Fails with: missing "<value>"
 * - not_contains: the value does not appear, ignoring case. Fails with: unexpected "<value>"
 * - regex: the pattern matches. Fails with: no match for /<pattern>/<flags>
 */
export function runCheck(check: Check, output: string): CheckResult {
  const result = (pass: boolean, failure: string): CheckResult => ({ kind: check.kind, pass, message: pass ? "" : failure });
  switch (check.kind) {
    case "exact":
      return result(normalise(output) === normalise(check.value), `expected "${normalise(check.value)}", got "${normalise(output)}"`);
    case "contains": {
      const found = check.caseSensitive ? output.includes(check.value) : output.toLowerCase().includes(check.value.toLowerCase());
      return result(found, `missing "${check.value}"`);
    }
    case "not_contains":
      return result(!output.toLowerCase().includes(check.value.toLowerCase()), `unexpected "${check.value}"`);
    case "regex":
      return result(new RegExp(check.pattern, check.flags).test(output), `no match for /${check.pattern}/${check.flags ?? ""}`);
  }
}

/** A case passes when every one of its checks passes. Failures are the messages of the failing checks, in order. */
export function gradeCase(goldenCase: GoldenCase, output: string): CaseGrade {
  const failures = goldenCase.checks.map((check) => runCheck(check, output)).filter((r) => !r.pass).map((r) => r.message);
  return { id: goldenCase.id, pass: failures.length === 0, failures };
}

/**
 * Finds problems in a dataset before it is used, in case order:
 * "<id>: duplicate id", "<id>: no checks", "<id>: no tags", "<id>: invalid regex /<pattern>/".
 */
export function validateDataset(cases: readonly GoldenCase[]): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const c of cases) {
    if (seen.has(c.id)) problems.push(`${c.id}: duplicate id`);
    seen.add(c.id);
    if (c.checks.length === 0) problems.push(`${c.id}: no checks`);
    if (c.tags.length === 0) problems.push(`${c.id}: no tags`);
    for (const check of c.checks) {
      if (check.kind !== "regex") continue;
      try {
        new RegExp(check.pattern, check.flags);
      } catch {
        problems.push(`${c.id}: invalid regex /${check.pattern}/`);
      }
    }
  }
  return problems;
}
