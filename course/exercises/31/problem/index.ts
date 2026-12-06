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
  // TODO: return the toolCalls of every assistant message, flattened, in order.
  throw new Error("Not implemented: extractToolCalls");
}

/** True when the names are equal and every expected argument deep-equals the actual one. */
export function callMatches(expected: ExpectedCall, actual: ToolCall): boolean {
  // TODO: false when the names differ. Otherwise every [key, value] in expected.args (none means {}) must be a key
  // of actual.args whose value is deeply equal (compare arrays and objects by content; write a small helper).
  throw new Error("Not implemented: callMatches");
}

/**
 * Greedy: list the most specific expected call first when argument subsets overlap.
 * Matches each expected call, in order, to the first unused actual call that matches it. With "in_order", the search
 * for each expected call starts after the previous match. Precision is matched / actual calls and recall is
 * matched / expected calls (each is 1 when its denominator is 0). Missing and unexpected list tool names.
 */
export function scoreToolCalls(expected: readonly ExpectedCall[], actual: readonly ToolCall[], options: ScoreOptions): ToolCallScore {
  // TODO: for each expected call in order, find the first actual call not used yet that callMatches it.
  // With "in_order" start that search just after the previous match; with "any_order" start at 0.
  // No match: push the expected name onto missing. Match: mark that actual call used.
  // unexpected: names of actual calls never used, in order.
  // precision = matched / actual.length (1 when there are no actual calls);
  // recall = matched / expected.length (1 when nothing was expected);
  // pass = nothing missing and (allowExtra or nothing unexpected).
  throw new Error("Not implemented: scoreToolCalls");
}
