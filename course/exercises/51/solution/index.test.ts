import { beforeAll, describe, expect, test } from "vitest";
import { aggregate, generationCost, percentile, traceLatencyMs, type Aggregate, type Observation } from "./index.ts";
import { prices, traces } from "./traces.ts";

const gen = (model: string | undefined, input: number, output: number): Observation => ({
  id: "g",
  parentObservationId: null,
  type: "GENERATION",
  name: "g",
  startTime: "2026-01-01T00:00:00.000Z",
  model,
  usage: { input, output },
});

describe("generationCost", () => {
  test("prices input and output tokens per million", () => {
    // 800 x 0.5 / 1e6 + 50 x 2 / 1e6 = 0.0004 + 0.0001
    expect(generationCost(gen("harbour-small", 800, 50), prices)).toBeCloseTo(0.0005, 10);
    expect(generationCost(gen("harbour-large", 3000, 400), prices)).toBeCloseTo(0.015, 10);
  });

  test("is undefined when it cannot be priced", () => {
    expect(generationCost(gen("harbour-experimental", 100, 10), prices)).toBeUndefined();
    expect(generationCost(gen(undefined, 100, 10), prices)).toBeUndefined();
    expect(generationCost({ ...gen("harbour-small", 1, 1), type: "SPAN" }, prices)).toBeUndefined();
  });
});

describe("traceLatencyMs", () => {
  test("runs from the earliest start to the latest end", () => {
    expect(traces.map(traceLatencyMs)).toEqual([2000, 3900, 1500, 8000, 2500]);
  });

  test("counts an observation without an end at its start, and an empty trace as 0", () => {
    expect(traceLatencyMs({ id: "e", name: "e", observations: [] })).toBe(0);
    expect(
      traceLatencyMs({
        id: "x",
        name: "x",
        observations: [
          { ...gen("m", 0, 0), startTime: "2026-01-01T00:00:00.000Z", endTime: "2026-01-01T00:00:00.500Z" },
          { ...gen("m", 0, 0), type: "EVENT", startTime: "2026-01-01T00:00:01.000Z", endTime: null },
        ],
      }),
    ).toBe(1000);
  });
});

describe("percentile", () => {
  const values = [3900, 2000, 8000, 1500, 2500];

  test("uses the nearest-rank method", () => {
    expect(percentile(values, 50)).toBe(2500);
    expect(percentile(values, 95)).toBe(8000);
    expect(percentile(values, 20)).toBe(1500);
    expect(percentile(values, 21)).toBe(2000);
    expect(percentile(values, 0)).toBe(1500);
    expect(percentile(values, 100)).toBe(8000);
  });

  test("does not reorder the caller's list, and refuses an empty one", () => {
    percentile(values, 50);
    expect(values).toEqual([3900, 2000, 8000, 1500, 2500]);
    expect(() => percentile([], 50)).toThrow("No values");
  });
});

describe("aggregate", () => {
  let result: Aggregate;
  beforeAll(() => {
    result = aggregate(traces, prices);
  });

  test("totals cost, tokens and unpriced generations", () => {
    expect(result.traces).toBe(5);
    expect(result.totalCostUsd).toBeCloseTo(0.019473, 10);
    expect(result.costPerTrace).toBeCloseTo(0.0038946, 10);
    expect(result.tokens).toEqual({ input: 7130, output: 754 });
    expect(result.unpricedGenerations).toBe(1);
  });

  test("reports latency percentiles across traces", () => {
    expect(result.latencyMs).toEqual({ p50: 2500, p95: 8000, max: 8000 });
  });

  test("breaks totals down by model, in first-seen order", () => {
    expect(Object.keys(result.byModel)).toEqual(["harbour-small", "harbour-large", "harbour-experimental"]);
    expect(result.byModel["harbour-small"]).toMatchObject({ calls: 4, input: 3530, output: 304, priced: true });
    expect(result.byModel["harbour-small"].costUsd).toBeCloseTo(0.002373, 10);
    expect(result.byModel["harbour-large"].costUsd).toBeCloseTo(0.0171, 10);
    expect(result.byModel["harbour-experimental"]).toEqual({ calls: 1, input: 100, output: 10, costUsd: 0, priced: false });
  });

  test("handles no traces without dividing by zero", () => {
    expect(aggregate([], prices)).toEqual({
      traces: 0,
      totalCostUsd: 0,
      costPerTrace: 0,
      unpricedGenerations: 0,
      tokens: { input: 0, output: 0 },
      latencyMs: { p50: 0, p95: 0, max: 0 },
      byModel: {},
    });
  });
});
