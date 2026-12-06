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
  const seen: Message[][] = [];
  let index = 0;
  return {
    seen,
    async next(messages) {
      seen.push(structuredClone([...messages]));
      if (index >= turns.length) throw new Error("Script exhausted");
      return turns[index++];
    },
  };
}

/** Runs the loop for one user message, for at most `maxTurns` model calls. */
export async function runAgent(
  model: Model,
  tools: Record<string, ToolHandler>,
  userMessage: string,
  maxTurns = 5,
): Promise<AgentResult> {
  const messages: Message[] = [{ role: "user", content: userMessage }];
  for (let turn = 1; turn <= maxTurns; turn++) {
    const reply = await model.next(messages);
    const calls = reply.toolCalls ?? [];
    messages.push(calls.length ? { role: "assistant", content: reply.text ?? "", toolCalls: calls } : { role: "assistant", content: reply.text ?? "" });
    if (calls.length === 0) return { answer: reply.text ?? "", stopReason: "answer", turns: turn, messages };
    for (const call of calls) {
      const result = await tools[call.name](call.args);
      messages.push({ role: "tool", toolCallId: call.id, content: JSON.stringify(result) });
    }
  }
  return { answer: "", stopReason: "max_turns", turns: maxTurns, messages };
}
