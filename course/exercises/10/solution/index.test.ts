import { describe, expect, test } from "vitest";
import { harbourTools, runAgent, scriptedModel, type ToolHandler } from "./index.ts";

describe("scriptedModel", () => {
  test("returns the scripted turns in order", async () => {
    const model = scriptedModel([{ text: "one" }, { text: "two" }]);
    expect(await model.next([])).toEqual({ text: "one" });
    expect(await model.next([])).toEqual({ text: "two" });
  });

  test("records a copy of the messages it was sent on each call", async () => {
    const model = scriptedModel([{ text: "ok" }]);
    const messages = [{ role: "user" as const, content: "hi" }];
    await model.next(messages);
    messages.push({ role: "user", content: "changed later" });
    expect(model.seen).toEqual([[{ role: "user", content: "hi" }]]);
  });

  test("throws when the script runs out", async () => {
    const model = scriptedModel([]);
    await expect(model.next([])).rejects.toThrow("Script exhausted");
  });
});

describe("runAgent", () => {
  test("returns the answer at once when the model calls no tools", async () => {
    const model = scriptedModel([{ text: "Routed to billing." }]);
    const result = await runAgent(model, harbourTools, "Invoice question");
    expect(result).toMatchObject({ answer: "Routed to billing.", stopReason: "answer", turns: 1 });
    expect(result.messages).toEqual([
      { role: "user", content: "Invoice question" },
      { role: "assistant", content: "Routed to billing." },
    ]);
  });

  test("runs a requested tool and sends its result back as a tool message", async () => {
    const model = scriptedModel([
      { toolCalls: [{ id: "c1", name: "lookup_account", args: { customer: "Quayside Books" } }] },
      { text: "Quayside Books is past due: route to billing." },
    ]);
    const result = await runAgent(model, harbourTools, "We cannot log in");
    expect(result.stopReason).toBe("answer");
    expect(result.turns).toBe(2);
    expect(model.seen[1]).toEqual([
      { role: "user", content: "We cannot log in" },
      { role: "assistant", content: "", toolCalls: [{ id: "c1", name: "lookup_account", args: { customer: "Quayside Books" } }] },
      { role: "tool", toolCallId: "c1", content: JSON.stringify({ plan: "starter", seats: 3, status: "past_due" }) },
    ]);
  });

  test("runs every tool call in one turn, in order, before asking the model again", async () => {
    const order: string[] = [];
    const tools: Record<string, ToolHandler> = {
      a: async () => (order.push("a"), 1),
      b: () => (order.push("b"), 2),
    };
    const model = scriptedModel([
      { text: "Checking both.", toolCalls: [{ id: "x", name: "a", args: {} }, { id: "y", name: "b", args: {} }] },
      { text: "Done." },
    ]);
    const result = await runAgent(model, tools, "go");
    expect(order).toEqual(["a", "b"]);
    expect(result.messages.slice(1, 4)).toEqual([
      { role: "assistant", content: "Checking both.", toolCalls: [{ id: "x", name: "a", args: {} }, { id: "y", name: "b", args: {} }] },
      { role: "tool", toolCallId: "x", content: "1" },
      { role: "tool", toolCallId: "y", content: "2" },
    ]);
  });

  test("stops after maxTurns model calls when the model keeps calling tools", async () => {
    const call = { id: "c", name: "search_kb", args: { query: "invoice" } };
    const model = scriptedModel([{ toolCalls: [call] }, { toolCalls: [call] }, { toolCalls: [call] }, { text: "never reached" }]);
    const result = await runAgent(model, harbourTools, "Invoice", 3);
    expect(result).toMatchObject({ answer: "", stopReason: "max_turns", turns: 3 });
    expect(model.seen).toHaveLength(3);
  });
});
