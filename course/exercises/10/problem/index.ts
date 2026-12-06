// The agent loop: ask the model, run the tools it asks for, send the results back, repeat until it answers.

export interface ToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export type Message =
  | { role: "user"; content: string }
  | { role: "assistant"; content: string; toolCalls?: ToolCall[] }
  | { role: "tool"; toolCallId: string; content: string };

/** One model response: some text, and optionally tool calls the model wants the host to run. */
export interface ModelTurn {
  text?: string;
  toolCalls?: ToolCall[];
}

export interface Model {
  next(messages: readonly Message[]): Promise<ModelTurn>;
}

export type ToolHandler = (args: Record<string, unknown>) => unknown | Promise<unknown>;

export interface AgentResult {
  answer: string;
  stopReason: "answer" | "max_turns";
  turns: number;
  messages: Message[];
}

/** Harbour Analytics tools with fixed data, so every run is the same. */
export const harbourTools: Record<string, ToolHandler> = {
  lookup_account: ({ customer }) =>
    ({
      "Tidewater Foods": { plan: "business", seats: 40, status: "active" },
      "Quayside Books": { plan: "starter", seats: 3, status: "past_due" },
    })[String(customer)] ?? { error: "no such customer" },
  search_kb: ({ query }) =>
    String(query).toLowerCase().includes("invoice")
      ? [{ id: "KB-12", title: "Why an invoice shows two charges" }]
      : [],
};

/**
 * A fake model that returns the scripted turns in order. `seen` holds a copy of the messages it received on each
 * call, so tests can check what the agent sent back. It throws "Script exhausted" when asked for more turns.
 */
export function scriptedModel(turns: ModelTurn[]): Model & { seen: Message[][] } {
  // TODO: return an object with `seen` (an array) and an async `next(messages)` that:
  // - pushes structuredClone([...messages]) onto `seen`,
  // - throws "Script exhausted" when every turn has been returned,
  // - otherwise returns the next turn.
  throw new Error("Not implemented: scriptedModel");
}

/** Runs the loop for one user message, for at most `maxTurns` model calls. */
export async function runAgent(
  model: Model,
  tools: Record<string, ToolHandler>,
  userMessage: string,
  maxTurns = 5,
): Promise<AgentResult> {
  // TODO: start with one user message. For each turn from 1 to maxTurns:
  // - ask the model for its next turn with the messages so far;
  // - push an assistant message with its text ("" when absent), and toolCalls only when there are some;
  // - with no tool calls, return { answer, stopReason: "answer", turns, messages };
  // - otherwise run each tool in order and push { role: "tool", toolCallId, content: JSON.stringify(result) }.
  // After maxTurns, return { answer: "", stopReason: "max_turns", turns: maxTurns, messages }.
  throw new Error("Not implemented: runAgent");
}
