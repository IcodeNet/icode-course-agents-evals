// Five invented triage traces, and invented per-model prices. They are not any provider's real rates.
import type { Observation, Prices, Trace } from "./index.ts";

const at = (minute: number, ms: number) => new Date(Date.UTC(2026, 2, 2, 10, minute, 0, ms)).toISOString();

function run(id: string, minute: number, latency: number, generations: [string, number, number][]): Trace {
  const span: Observation = { id: `${id}-run`, parentObservationId: null, type: "SPAN", name: "agent-run", startTime: at(minute, 0), endTime: at(minute, latency) };
  const gens: Observation[] = generations.map(([model, input, output], i) => ({
    id: `${id}-g${i + 1}`,
    parentObservationId: span.id,
    type: "GENERATION",
    name: `model-turn-${i + 1}`,
    startTime: at(minute, 10 + i * 100),
    endTime: at(minute, 90 + i * 100),
    model,
    usage: { input, output },
  }));
  return { id, name: "triage-ticket", observations: [span, ...gens] };
}

export const traces: Trace[] = [
  run("t1", 1, 2000, [["harbour-small", 800, 50]]),
  run("t2", 2, 3900, [
    ["harbour-small", 820, 64],
    ["harbour-small", 1010, 120],
  ]),
  run("t3", 3, 1500, [["harbour-large", 500, 40]]),
  run("t4", 4, 8000, [
    ["harbour-large", 3000, 400],
    ["harbour-experimental", 100, 10],
  ]),
  run("t5", 5, 2500, [["harbour-small", 900, 70]]),
];

/** US dollars per million tokens. */
export const prices: Prices = {
  "harbour-small": { inputPerMillion: 0.5, outputPerMillion: 2 },
  "harbour-large": { inputPerMillion: 3, outputPerMillion: 15 },
};
