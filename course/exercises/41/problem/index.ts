// Calibration: compare the judge's labels with human labels on the same items, with agreement and Cohen's kappa.

export interface LabelledItem {
  id: string;
  human: string;
  judge: string;
}

export interface CalibrationReport {
  n: number;
  agreement: number;
  kappa: number;
  /** Ids where the judge and the human disagree, in item order. */
  disagreements: string[];
  calibrated: boolean;
}

/** The share of items where both raters gave the same label. */
export function percentAgreement(a: readonly string[], b: readonly string[]): number {
  // TODO: throw "Label lists differ in length" or "No labels" when the lists cannot be compared
  // (cohensKappa and confusionMatrix need the same checks). Return matching labels / total.
  throw new Error("Not implemented: percentAgreement");
}

/** Counts: matrix[humanLabel][judgeLabel], for every pair of labels in `labels` (zero when none). */
export function confusionMatrix(human: readonly string[], judge: readonly string[], labels: readonly string[]): Record<string, Record<string, number>> {
  // TODO: start every [human][judge] pair of labels at 0, then count each item once.
  throw new Error("Not implemented: confusionMatrix");
}

/**
 * Cohen's kappa: (po - pe) / (1 - pe), where po is the observed agreement and pe the agreement expected by chance,
 * the sum over labels of (share of a using it) x (share of b using it). When pe is 1 (both raters always give the
 * same single label), kappa is undefined (0/0); this step returns 1 by convention.
 */
export function cohensKappa(a: readonly string[], b: readonly string[]): number {
  // TODO: follow the doc comment above. Collect the labels used by either rater.
  throw new Error("Not implemented: cohensKappa");
}

/** Agreement, kappa and disagreements for a labelled set. The judge is calibrated when kappa >= minKappa. */
export function calibrationReport(items: readonly LabelledItem[], minKappa: number): CalibrationReport {
  // TODO: n, agreement, kappa, the ids where human and judge differ, and calibrated (kappa >= minKappa).
  throw new Error("Not implemented: calibrationReport");
}
