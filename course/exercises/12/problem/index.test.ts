import { describe, expect, test } from "vitest";
import { callKey, runAgent, scriptedModel, type Limits, type ToolHandler } from "./index.ts";

const limits: Limits = { maxTurns: 6, maxToolCalls: 10, maxRepeats: 2, finalTool: "route_ticket" };
const decision = { category: "billing", priority: "high", reason: "Charged twice for March." };

const routed: unknown[] = [];
const tools: Record<string, ToolHandler> = {
  lookup_account: ({ customer }) => {
    if (customer !== "Tidewater Foods") throw new Error("no such customer");
    return { plan: "business", status: "active" };
  },
  search_kb: () => [],
  route_ticket: (args) => (routed.push(args), { routed: true }),
};

describe("callKey", () => {
  test("is the same whatever order the arguments are in, at every level", () => {
    expect(callKey({ name: "t", args: { a: 1, b: { y: 2, x: 1 } } })).toBe(callKey({ name: "t", args: { b: { x: 1, y: 2 }, a: 1 } }));
    expect(callKey({ name: "t", args: { b: 2, a: 1 } })).toBe('t:{"a":1,"b":2}');
  });

  test("differs when the name or a value differs", () => {
    expect(callKey({ name: "t", args: { a: 1 } })).not.toBe(callKey({ name: "u", args: { a: 1 } }));
    expect(callKey({ name: "t", args: { a: [1, 2] } })).not.toBe(callKey({ name: "t", args: { a: [2, 1] } }));
  });
});

describe("runAgent", () => {
  test("stops on a successful call to the final tool and returns its arguments", async () => {
    routed.length = 0;
    const model = scriptedModel([
      { toolCalls: [{ id: "1", name: "lookup_account", args: { customer: "Tidewater Foods" } }] },
      { text: "Routing.", toolCalls: [{ id: "2", name: "route_ticket", args: decision }] },
    ]);
    const result = await runAgent(model, tools, "Charged twice", limits);
    expect(result).toMatchObject({ stopReason: "final_tool", final: decision, turns: 2, toolCalls: 2, answer: "" });
    expect(routed).toEqual([decision]);
    expect(result.messages.at(-1)).toEqual({ role: "tool", toolCallId: "2", content: '{"routed":true}' });
  });

  test("still stops with an answer when the model replies with text only", async () => {
    const result = await runAgent(scriptedModel([{ text: "Need more detail from the customer." }]), tools, "Hi", limits);
    expect(result).toMatchObject({ stopReason: "answer", answer: "Need more detail from the customer.", turns: 1, toolCalls: 0 });
  });

  test("sends a tool error back as a result so the model can recover", async () => {
    const model = scriptedModel([
      { toolCalls: [{ id: "1", name: "lookup_account", args: { customer: "Tidewater" } }] },
      { toolCalls: [{ id: "2", name: "lookup_account", args: { customer: "Tidewater Foods" } }] },
      { text: "Active business account." },
    ]);
    const result = await runAgent(model, tools, "Who is this?", limits);
    expect(result.stopReason).toBe("answer");
    expect(result.messages[2]).toEqual({ role: "tool", toolCallId: "1", content: '{"error":"no such customer"}' });
  });

  test("sends an unknown tool back as an error result", async () => {
    const model = scriptedModel([{ toolCalls: [{ id: "1", name: "refund_customer", args: {} }] }, { text: "I cannot refund." }]);
    const result = await runAgent(model, tools, "Refund me", limits);
    expect(result.messages[2]).toEqual({ role: "tool", toolCallId: "1", content: '{"error":"Unknown tool: refund_customer"}' });
    expect(result.toolCalls).toBe(1);
  });

  test("does not stop on the final tool when that call fails", async () => {
    const failing = { ...tools, route_ticket: () => { throw new Error("queue offline"); } };
    const model = scriptedModel([{ toolCalls: [{ id: "1", name: "route_ticket", args: decision }] }, { text: "Could not route." }]);
    const result = await runAgent(model, failing, "Charged twice", limits);
    expect(result).toMatchObject({ stopReason: "answer", answer: "Could not route." });
  });

  test("stops when the same call would run more than maxRepeats times", async () => {
    const same = { name: "search_kb", args: { query: "invoice" } };
    const model = scriptedModel([
      { toolCalls: [{ id: "1", ...same }] },
      { toolCalls: [{ id: "2", name: "search_kb", args: { query: "invoice" } }] },
      { toolCalls: [{ id: "3", ...same }] },
    ]);
    const result = await runAgent(model, tools, "Invoice", limits);
    expect(result).toMatchObject({ stopReason: "repeated_call", turns: 3, toolCalls: 2 });
  });

  test("stops before running a call that would go over maxToolCalls", async () => {
    const model = scriptedModel([
      { toolCalls: [{ id: "1", name: "search_kb", args: { query: "a" } }, { id: "2", name: "search_kb", args: { query: "b" } }] },
      { toolCalls: [{ id: "3", name: "search_kb", args: { query: "c" } }] },
    ]);
    const result = await runAgent(model, tools, "x", { ...limits, maxToolCalls: 2 });
    expect(result).toMatchObject({ stopReason: "max_tool_calls", turns: 2, toolCalls: 2 });
  });

  test("stops after maxTurns model calls", async () => {
    const model = scriptedModel([
      { toolCalls: [{ id: "1", name: "search_kb", args: { query: "a" } }] },
      { toolCalls: [{ id: "2", name: "search_kb", args: { query: "b" } }] },
      { text: "too late" },
    ]);
    const result = await runAgent(model, tools, "x", { ...limits, maxTurns: 2 });
    expect(result).toMatchObject({ stopReason: "max_turns", turns: 2, toolCalls: 2, answer: "" });
  });
});
