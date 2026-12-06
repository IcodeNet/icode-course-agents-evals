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
  // TODO: trim, then replace every run of whitespace with one space.
  throw new Error("Not implemented: normalise");
}

/**
 * Runs one check against an output.
 * - exact: equal after normalise on both sides (case matters). Fails with: expected "<value>", got "<output>"
 * - contains: the value appears, ignoring case unless caseSensitive. Fails with: missing "<value>"
 * - not_contains: the value does not appear, ignoring case. Fails with: unexpected "<value>"
 * - regex: the pattern matches. Fails with: no match for /<pattern>/<flags>
 */
export function runCheck(check: Check, output: string): CheckResult {
  // TODO: switch on check.kind and return { kind, pass, message } with message "" when pass is true.
  // The doc comment above gives each rule and its failure message.
  throw new Error("Not implemented: runCheck");
}

/** A case passes when every one of its checks passes. Failures are the messages of the failing checks, in order. */
export function gradeCase(goldenCase: GoldenCase, output: string): CaseGrade {
  // TODO: run every check; pass is true when none fail; failures are the failing messages in order.
  throw new Error("Not implemented: gradeCase");
}

/**
 * Finds problems in a dataset before it is used, in case order:
 * "<id>: duplicate id", "<id>: no checks", "<id>: no tags", "<id>: invalid regex /<pattern>/".
 */
export function validateDataset(cases: readonly GoldenCase[]): string[] {
  // TODO: for each case, in order, add any of: "<id>: duplicate id" (an id seen before), "<id>: no checks",
  // "<id>: no tags", and "<id>: invalid regex /<pattern>/" for each regex that new RegExp(pattern, flags) rejects.
  throw new Error("Not implemented: validateDataset");
}
