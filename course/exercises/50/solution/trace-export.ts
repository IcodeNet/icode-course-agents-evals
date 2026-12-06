// One triage run, exported as JSON in the shape of a trace with observations and scores. All data is invented.
import type { Trace } from "./index.ts";

export const triageTrace: Trace = {
  id: "trace-7f3a",
  name: "triage-ticket",
  timestamp: "2026-03-02T09:15:00.000Z",
  sessionId: "ticket-T-1042",
  userId: "agent-harbour-triage",
  tags: ["triage", "billing"],
  observations: [
    // Listed out of order on purpose: exports do not promise any order.
    { id: "o4", traceId: "trace-7f3a", parentObservationId: "o1", type: "TOOL", name: "lookup_account", startTime: "2026-03-02T09:15:01.300Z", endTime: "2026-03-02T09:15:01.420Z" },
    { id: "o1", traceId: "trace-7f3a", parentObservationId: null, type: "SPAN", name: "agent-run", startTime: "2026-03-02T09:15:00.000Z", endTime: "2026-03-02T09:15:03.900Z" },
    {
      id: "o2",
      traceId: "trace-7f3a",
      parentObservationId: "o1",
      type: "GENERATION",
      name: "model-turn-1",
      startTime: "2026-03-02T09:15:00.050Z",
      endTime: "2026-03-02T09:15:01.250Z",
      model: "harbour-small",
      usage: { input: 820, output: 64 },
    },
    {
      id: "o5",
      traceId: "trace-7f3a",
      parentObservationId: "o1",
      type: "GENERATION",
      name: "model-turn-2",
      startTime: "2026-03-02T09:15:01.450Z",
      endTime: "2026-03-02T09:15:03.650Z",
      model: "harbour-small",
      usage: { input: 1010, output: 120 },
    },
    { id: "o6", traceId: "trace-7f3a", parentObservationId: "o1", type: "TOOL", name: "route_ticket", startTime: "2026-03-02T09:15:03.700Z", endTime: "2026-03-02T09:15:03.880Z" },
    { id: "o7", traceId: "trace-7f3a", parentObservationId: "o6", type: "EVENT", name: "ticket-routed", startTime: "2026-03-02T09:15:03.870Z", endTime: null },
  ],
  scores: [
    { id: "s1", traceId: "trace-7f3a", observationId: null, name: "reply-quality", value: 4, dataType: "NUMERIC", comment: "Judge: accurate, names billing" },
    { id: "s2", traceId: "trace-7f3a", observationId: "o6", name: "routed-correctly", value: 1, dataType: "BOOLEAN" },
    { id: "s3", traceId: "trace-7f3a", observationId: null, name: "user-feedback", value: "thumbs_up", dataType: "CATEGORICAL" },
    { id: "s4", traceId: "trace-7f3a", observationId: null, name: "reply-quality", value: 3, dataType: "NUMERIC", comment: "Support lead review" },
  ],
};
