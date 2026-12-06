import { describe, expect, test } from "vitest";
import { buildTree, durationMs, renderTree, scoresByName, type Observation } from "./index.ts";
import { triageTrace } from "./trace-export.ts";

const obs = (id: string, parent: string | null, startTime: string, extra: Partial<Observation> = {}): Observation => ({
  id,
  traceId: "t",
  parentObservationId: parent,
  type: "SPAN",
  name: id,
  startTime,
  endTime: startTime,
  ...extra,
});

describe("durationMs", () => {
  test("is the time between start and end", () => {
    expect(durationMs(triageTrace.observations[1])).toBe(3900);
    expect(durationMs(triageTrace.observations[2])).toBe(1200);
  });

  test("is 0 for an observation with no end time", () => {
    expect(durationMs(triageTrace.observations[5])).toBe(0);
    expect(durationMs(obs("x", null, "2026-01-01T00:00:00.000Z", { endTime: undefined }))).toBe(0);
  });
});

describe("buildTree", () => {
  test("nests observations under their parents, sorted by start time", () => {
    const [root, ...others] = buildTree(triageTrace.observations);
    expect(others).toEqual([]);
    expect(root.observation.id).toBe("o1");
    expect(root.children.map((c) => c.observation.id)).toEqual(["o2", "o4", "o5", "o6"]);
    expect(root.children[3].children.map((c) => c.observation.id)).toEqual(["o7"]);
  });

  test("treats an observation whose parent is missing as a root", () => {
    const roots = buildTree([obs("b", "missing", "2026-01-01T00:00:02.000Z"), obs("a", null, "2026-01-01T00:00:01.000Z")]);
    expect(roots.map((r) => r.observation.id)).toEqual(["a", "b"]);
  });

  test("breaks start-time ties by id", () => {
    const t = "2026-01-01T00:00:00.000Z";
    const roots = buildTree([obs("p", null, t), obs("c2", "p", t), obs("c1", "p", t)]);
    expect(roots[0].children.map((c) => c.observation.id)).toEqual(["c1", "c2"]);
  });
});

describe("renderTree", () => {
  test("draws the run as an indented outline with durations", () => {
    expect(renderTree(buildTree(triageTrace.observations))).toBe(
      [
        "SPAN agent-run (3900 ms)",
        "  GENERATION model-turn-1 (1200 ms)",
        "  TOOL lookup_account (120 ms)",
        "  GENERATION model-turn-2 (2200 ms)",
        "  TOOL route_ticket (180 ms)",
        "    EVENT ticket-routed",
      ].join("\n"),
    );
  });

  test("renders nothing for no observations", () => {
    expect(renderTree([])).toBe("");
  });
});

describe("scoresByName", () => {
  test("groups score values by name, keeping their order", () => {
    expect(scoresByName(triageTrace)).toEqual({
      "reply-quality": [4, 3],
      "routed-correctly": [1],
      "user-feedback": ["thumbs_up"],
    });
  });
});
