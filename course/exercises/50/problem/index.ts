// Traces, observations and scores: rebuild the tree of one agent run from a flat export and read it.

export type ObservationType = "SPAN" | "GENERATION" | "TOOL" | "EVENT";

export interface Observation {
  id: string;
  traceId: string;
  parentObservationId: string | null;
  type: ObservationType;
  name: string;
  startTime: string;
  endTime?: string | null;
  model?: string;
  usage?: { input: number; output: number };
}

export interface Score {
  id: string;
  traceId: string;
  /** Set when the score is about one observation; null when it is about the whole trace. */
  observationId?: string | null;
  name: string;
  value: number | string;
  dataType: "NUMERIC" | "BOOLEAN" | "CATEGORICAL";
  comment?: string;
}

export interface Trace {
  id: string;
  name: string;
  timestamp: string;
  sessionId?: string;
  userId?: string;
  tags: string[];
  observations: Observation[];
  scores: Score[];
}

export interface TreeNode {
  observation: Observation;
  children: TreeNode[];
}

/** Milliseconds from start to end; 0 when there is no end time (an event is a point in time). */
export function durationMs(observation: Observation): number {
  // TODO: Date.parse(endTime) - Date.parse(startTime), or 0 when there is no endTime.
  throw new Error("Not implemented: durationMs");
}

/**
 * Builds the tree from parentObservationId. An observation with no parent, or whose parent is not in the list, is
 * a root. Roots and every list of children are sorted by startTime, then by id.
 */
export function buildTree(observations: readonly Observation[]): TreeNode[] {
  // TODO: make a node { observation, children: [] } per observation, keyed by id. Put each node in its parent's
  // children, or in roots when it has no parent or the parent is not in the list. Then sort roots and every
  // children list (recursively) by startTime, then id.
  throw new Error("Not implemented: buildTree");
}

/**
 * One line per observation, depth-first, indented two spaces per level: "<TYPE> <name> (<duration> ms)",
 * or "<TYPE> <name>" for an EVENT. Lines are joined with "\n".
 */
export function renderTree(roots: readonly TreeNode[]): string {
  // TODO: walk depth-first and follow the doc comment above.
  throw new Error("Not implemented: renderTree");
}

/** Every score value grouped by score name, in the order the scores appear. */
export function scoresByName(trace: Trace): Record<string, (number | string)[]> {
  // TODO: group every score's value under its name, in order.
  throw new Error("Not implemented: scoresByName");
}
