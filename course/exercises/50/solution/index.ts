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
  if (!observation.endTime) return 0;
  return Date.parse(observation.endTime) - Date.parse(observation.startTime);
}

/**
 * Builds the tree from parentObservationId. An observation with no parent, or whose parent is not in the list, is
 * a root. Roots and every list of children are sorted by startTime, then by id.
 */
export function buildTree(observations: readonly Observation[]): TreeNode[] {
  const nodes = new Map(observations.map((o) => [o.id, { observation: o, children: [] as TreeNode[] }]));
  const roots: TreeNode[] = [];
  for (const node of nodes.values()) {
    const parent = node.observation.parentObservationId ? nodes.get(node.observation.parentObservationId) : undefined;
    (parent ? parent.children : roots).push(node);
  }
  const order = (a: TreeNode, b: TreeNode) =>
    a.observation.startTime.localeCompare(b.observation.startTime) || a.observation.id.localeCompare(b.observation.id);
  const sort = (list: TreeNode[]) => {
    list.sort(order);
    list.forEach((n) => sort(n.children));
  };
  sort(roots);
  return roots;
}

/**
 * One line per observation, depth-first, indented two spaces per level: "<TYPE> <name> (<duration> ms)",
 * or "<TYPE> <name>" for an EVENT. Lines are joined with "\n".
 */
export function renderTree(roots: readonly TreeNode[]): string {
  const lines: string[] = [];
  const walk = (node: TreeNode, depth: number) => {
    const o = node.observation;
    lines.push(`${"  ".repeat(depth)}${o.type} ${o.name}${o.type === "EVENT" ? "" : ` (${durationMs(o)} ms)`}`);
    node.children.forEach((c) => walk(c, depth + 1));
  };
  roots.forEach((r) => walk(r, 0));
  return lines.join("\n");
}

/** Every score value grouped by score name, in the order the scores appear. */
export function scoresByName(trace: Trace): Record<string, (number | string)[]> {
  const grouped: Record<string, (number | string)[]> = {};
  for (const score of trace.scores) (grouped[score.name] ??= []).push(score.value);
  return grouped;
}
