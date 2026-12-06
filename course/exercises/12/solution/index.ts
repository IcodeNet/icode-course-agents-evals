// Stopping conditions: a final tool, turn and tool-call budgets, repeated-call detection, and tool errors as results.

export interface ToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export type Message =
  | { role: "user"; content: string }
  | { role: "assistant"; content: string; toolCalls?: ToolCall[] }
  | { role: "tool"; toolCallId: string; content: string };

export interface ModelTurn {
  text?: string;
  toolCalls?: ToolCall[];
}

export interface Model {
  next(messages: readonly Message[]): Promise<ModelTurn>;
}

export type ToolHandler = (args: Record<string, unknown>) => unknown | Promise<unknown>;

export interface Limits {
  maxTurns: number;
  maxToolCalls: number;
  /** How many times the same call (name and arguments) may run. One more stops the run. */
  maxRepeats: number;
  /** A tool whose successful call ends the run, with its arguments as the final decision. */
  finalTool?: string;
}

export type StopReason = "answer" | "final_tool" | "max_turns" | "max_tool_calls" | "repeated_call";

export interface RunResult {
  stopReason: StopReason;
  answer: string;
  final?: Record<string, unknown>;
  turns: number;
  toolCalls: number;
  messages: Message[];
}

/** A fake model that returns the scripted turns in order (built in step 1.1). */
export function scriptedModel(turns: ModelTurn[]): Model {
  let index = 0;
  return {
    async next() {
      if (index >= turns.length) throw new Error("Script exhausted");
      return turns[index++];
    },
  };
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value && typeof value === "object")
    return Object.fromEntries(Object.keys(value).sort().map((k) => [k, sortKeys((value as Record<string, unknown>)[k])]));
  return value;
}

/** A stable key for a call: its name and its arguments with object keys sorted at every level. */
export function callKey(call: Pick<ToolCall, "name" | "args">): string {
  return `${call.name}:${JSON.stringify(sortKeys(call.args))}`;
}

/** Runs the loop with every limit in `limits`. Tool errors and unknown tools go back to the model as results. */
export async function runAgent(model: Model, tools: Record<string, ToolHandler>, userMessage: string, limits: Limits): Promise<RunResult> {
  const messages: Message[] = [{ role: "user", content: userMessage }];
  const counts = new Map<string, number>();
  let toolCalls = 0;
  const stop = (stopReason: StopReason, turns: number, extra: Partial<RunResult> = {}): RunResult => ({
    stopReason,
    answer: "",
    turns,
    toolCalls,
    messages,
    ...extra,
  });

  for (let turn = 1; turn <= limits.maxTurns; turn++) {
    const reply = await model.next(messages);
    const calls = reply.toolCalls ?? [];
    messages.push(calls.length ? { role: "assistant", content: reply.text ?? "", toolCalls: calls } : { role: "assistant", content: reply.text ?? "" });
    if (calls.length === 0) return stop("answer", turn, { answer: reply.text ?? "" });

    for (const call of calls) {
      if (toolCalls >= limits.maxToolCalls) return stop("max_tool_calls", turn);
      const key = callKey(call);
      const seen = (counts.get(key) ?? 0) + 1;
      if (seen > limits.maxRepeats) return stop("repeated_call", turn);
      counts.set(key, seen);
      toolCalls++;

      const handler = tools[call.name];
      let content: string;
      let failed = true;
      if (!handler) content = JSON.stringify({ error: `Unknown tool: ${call.name}` });
      else {
        try {
          content = JSON.stringify(await handler(call.args));
          failed = false;
        } catch (error) {
          content = JSON.stringify({ error: error instanceof Error ? error.message : String(error) });
        }
      }
      messages.push({ role: "tool", toolCallId: call.id, content });
      if (!failed && call.name === limits.finalTool) return stop("final_tool", turn, { final: call.args });
    }
  }
  return stop("max_turns", limits.maxTurns);
}
