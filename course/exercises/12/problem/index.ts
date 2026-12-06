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

/** A stable key for a call: its name and its arguments with object keys sorted at every level. */
export function callKey(call: Pick<ToolCall, "name" | "args">): string {
  // TODO: return `${name}:${JSON.stringify(args)}` with object keys sorted at every level (arrays keep their order).
  throw new Error("Not implemented: callKey");
}

/** Runs the loop with every limit in `limits`. Tool errors and unknown tools go back to the model as results. */
export async function runAgent(model: Model, tools: Record<string, ToolHandler>, userMessage: string, limits: Limits): Promise<RunResult> {
  // TODO: the loop from step 1.1, with these rules for each tool call, in this order:
  // 1. if toolCalls already equals maxToolCalls, stop with "max_tool_calls" (the call does not run);
  // 2. count the call by callKey; if this would be run number maxRepeats + 1, stop with "repeated_call";
  // 3. count it in toolCalls, then run it. The tool message content is JSON.stringify of:
  //    the result; or { error: "Unknown tool: <name>" }; or { error: <message> } when the handler throws;
  // 4. if the call succeeded and its name is limits.finalTool, stop with "final_tool" and final: call.args.
  // A reply with no tool calls stops with "answer". After maxTurns, stop with "max_turns" (turns: maxTurns).
  // Every result has stopReason, answer ("" unless stopReason is "answer"), turns, toolCalls and messages.
  throw new Error("Not implemented: runAgent");
}
