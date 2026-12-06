// Cost and latency aggregation: price each generation, measure each trace, and roll many traces up.

export interface Observation {
  id: string;
  parentObservationId: string | null;
  type: "SPAN" | "GENERATION" | "TOOL" | "EVENT";
  name: string;
  startTime: string;
  endTime?: string | null;
  model?: string;
  usage?: { input: number; output: number };
}

export interface Trace {
  id: string;
  name: string;
  observations: Observation[];
}

/** US dollars per million tokens, per model. */
export type Prices = Record<string, { inputPerMillion: number; outputPerMillion: number }>;

export interface ModelTotals {
  calls: number;
  input: number;
  output: number;
  costUsd: number;
  priced: boolean;
}

export interface Aggregate {
  traces: number;
  totalCostUsd: number;
  costPerTrace: number;
  unpricedGenerations: number;
  tokens: { input: number; output: number };
  latencyMs: { p50: number; p95: number; max: number };
  byModel: Record<string, ModelTotals>;
}

/**
 * The cost of one generation in US dollars: input tokens x input price + output tokens x output price, with prices
 * per million tokens. Undefined when the observation is not a generation, has no model or usage, or its model has no price.
 */
export function generationCost(observation: Observation, prices: Prices): number | undefined {
  // TODO: follow the doc comment above.
  throw new Error("Not implemented: generationCost");
}

/** From the earliest start to the latest end (or start, for observations with no end) in the trace; 0 when it is empty. */
export function traceLatencyMs(trace: Trace): number {
  // TODO: latest end (endTime, or startTime when there is none) minus earliest start; 0 for no observations.
  throw new Error("Not implemented: traceLatencyMs");
}

/** Nearest-rank percentile: sort ascending and take the value at rank ceil(p / 100 x n), with rank at least 1. */
export function percentile(values: readonly number[], p: number): number {
  // TODO: throw "No values" for an empty list. Sort a copy, then follow the doc comment above.
  throw new Error("Not implemented: percentile");
}

/** Rolls traces up into cost, tokens, latency percentiles and per-model totals (models in first-seen order). */
export function aggregate(traces: readonly Trace[], prices: Prices): Aggregate {
  // TODO: for every GENERATION with a model and usage: add its tokens to the totals and to byModel[model]
  // ({ calls, input, output, costUsd, priced }, priced is whether the model has a price), and add its cost when
  // generationCost returns one; otherwise count it in unpricedGenerations.
  // costPerTrace is totalCostUsd / traces (0 with no traces). latencyMs holds p50, p95 and max of traceLatencyMs
  // over all traces, or all zeros with no traces.
  throw new Error("Not implemented: aggregate");
}
