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

function checkLengths(a: readonly string[], b: readonly string[]): void {
  if (a.length !== b.length) throw new Error("Label lists differ in length");
  if (a.length === 0) throw new Error("No labels");
}

/** The share of items where both raters gave the same label. */
export function percentAgreement(a: readonly string[], b: readonly string[]): number {
  checkLengths(a, b);
  return a.filter((label, i) => label === b[i]).length / a.length;
}

/** Counts: matrix[humanLabel][judgeLabel], for every pair of labels in `labels` (zero when none). */
export function confusionMatrix(human: readonly string[], judge: readonly string[], labels: readonly string[]): Record<string, Record<string, number>> {
  checkLengths(human, judge);
  const matrix = Object.fromEntries(labels.map((h) => [h, Object.fromEntries(labels.map((j) => [j, 0]))]));
  human.forEach((h, i) => matrix[h][judge[i]]++);
  return matrix;
}

/**
 * Cohen's kappa: (po - pe) / (1 - pe), where po is the observed agreement and pe the agreement expected by chance,
 * the sum over labels of (share of a using it) x (share of b using it). When pe is 1 (both raters always give the
 * same single label), kappa is undefined (0/0); this step returns 1 by convention.
 */
export function cohensKappa(a: readonly string[], b: readonly string[]): number {
  const po = percentAgreement(a, b);
  const n = a.length;
  const labels = new Set([...a, ...b]);
  let pe = 0;
  for (const label of labels) pe += (a.filter((x) => x === label).length / n) * (b.filter((x) => x === label).length / n);
  if (pe === 1) return 1;
  return (po - pe) / (1 - pe);
}

/** Agreement, kappa and disagreements for a labelled set. The judge is calibrated when kappa >= minKappa. */
export function calibrationReport(items: readonly LabelledItem[], minKappa: number): CalibrationReport {
  const human = items.map((i) => i.human);
  const judge = items.map((i) => i.judge);
  const kappa = cohensKappa(human, judge);
  return {
    n: items.length,
    agreement: percentAgreement(human, judge),
    kappa,
    disagreements: items.filter((i) => i.human !== i.judge).map((i) => i.id),
    calibrated: kappa >= minKappa,
  };
}
