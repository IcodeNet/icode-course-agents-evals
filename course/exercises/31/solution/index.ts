// Tool-call correctness: did the agent call the right tools, with the right arguments, in the right order?

export interface ToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export type Message =
  | { role: "user"; content: string }
  | { role: "assistant"; content: string; toolCalls?: ToolCall[] }
  | { role: "tool"; toolCallId: string; content: string };

/** An expected call: a tool name, and optionally the arguments that must match (other arguments are ignored). */
export interface ExpectedCall {
  name: string;
  args?: Record<string, unknown>;
}

export interface ScoreOptions {
  /** "in_order": matched calls must appear in the expected order. "any_order": order does not matter. */
  order: "in_order" | "any_order";
  /** When true, extra calls the case did not expect do not fail it. */
  allowExtra: boolean;
}

export interface ToolCallScore {
  pass: boolean;
  precision: number;
  recall: number;
  missing: string[];
  unexpected: string[];
}

/** Every tool call in a transcript, in the order the assistant made them. */
export function extractToolCalls(messages: readonly Message[]): ToolCall[] {
  return messages.flatMap((m) => (m.role === "assistant" ? (m.toolCalls ?? []) : []));
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k) => deepEqual((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}

/** True when the names are equal and every expected argument deep-equals the actual one. */
export function callMatches(expected: ExpectedCall, actual: ToolCall): boolean {
  if (expected.name !== actual.name) return false;
  return Object.entries(expected.args ?? {}).every(([key, value]) => key in actual.args && deepEqual(value, actual.args[key]));
}

/**
 * Greedy: list the most specific expected call first when argument subsets overlap.
 * Matches each expected call, in order, to the first unused actual call that matches it. With "in_order", the search
 * for each expected call starts after the previous match. Precision is matched / actual calls and recall is
 * matched / expected calls (each is 1 when its denominator is 0). Missing and unexpected list tool names.
 */
export function scoreToolCalls(expected: readonly ExpectedCall[], actual: readonly ToolCall[], options: ScoreOptions): ToolCallScore {
  const used = new Set<number>();
  const missing: string[] = [];
  let from = 0;
  for (const want of expected) {
    let found = -1;
    for (let i = options.order === "in_order" ? from : 0; i < actual.length; i++) {
      if (!used.has(i) && callMatches(want, actual[i])) {
        found = i;
        break;
      }
    }
    if (found === -1) missing.push(want.name);
    else {
      used.add(found);
      from = found + 1;
    }
  }
  const matched = used.size;
  const unexpected = actual.filter((_, i) => !used.has(i)).map((c) => c.name);
  const precision = actual.length === 0 ? 1 : matched / actual.length;
  const recall = expected.length === 0 ? 1 : matched / expected.length;
  return { pass: missing.length === 0 && (options.allowExtra || unexpected.length === 0), precision, recall, missing, unexpected };
}
