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
  if (observation.type !== "GENERATION" || !observation.model || !observation.usage) return undefined;
  const price = prices[observation.model];
  if (!price) return undefined;
  return (observation.usage.input * price.inputPerMillion + observation.usage.output * price.outputPerMillion) / 1_000_000;
}

/** From the earliest start to the latest end (or start, for observations with no end) in the trace; 0 when it is empty. */
export function traceLatencyMs(trace: Trace): number {
  if (trace.observations.length === 0) return 0;
  const starts = trace.observations.map((o) => Date.parse(o.startTime));
  const ends = trace.observations.map((o) => Date.parse(o.endTime ?? o.startTime));
  return Math.max(...ends) - Math.min(...starts);
}

/** Nearest-rank percentile: sort ascending and take the value at rank ceil(p / 100 x n), with rank at least 1. */
export function percentile(values: readonly number[], p: number): number {
  if (values.length === 0) throw new Error("No values");
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.max(1, Math.ceil((p / 100) * sorted.length));
  return sorted[rank - 1];
}

/** Rolls traces up into cost, tokens, latency percentiles and per-model totals (models in first-seen order). */
export function aggregate(traces: readonly Trace[], prices: Prices): Aggregate {
  const byModel: Record<string, ModelTotals> = {};
  let totalCostUsd = 0;
  let unpricedGenerations = 0;
  const tokens = { input: 0, output: 0 };
  for (const trace of traces) {
    for (const o of trace.observations) {
      if (o.type !== "GENERATION" || !o.model || !o.usage) continue;
      const cost = generationCost(o, prices);
      const totals = (byModel[o.model] ??= { calls: 0, input: 0, output: 0, costUsd: 0, priced: cost !== undefined });
      totals.calls++;
      totals.input += o.usage.input;
      totals.output += o.usage.output;
      tokens.input += o.usage.input;
      tokens.output += o.usage.output;
      if (cost === undefined) unpricedGenerations++;
      else {
        totals.costUsd += cost;
        totalCostUsd += cost;
      }
    }
  }
  const latencies = traces.map(traceLatencyMs);
  return {
    traces: traces.length,
    totalCostUsd,
    costPerTrace: traces.length ? totalCostUsd / traces.length : 0,
    unpricedGenerations,
    tokens,
    latencyMs: latencies.length
      ? { p50: percentile(latencies, 50), p95: percentile(latencies, 95), max: Math.max(...latencies) }
      : { p50: 0, p95: 0, max: 0 },
    byModel,
  };
}
