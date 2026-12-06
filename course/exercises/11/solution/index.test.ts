import { describe, expect, test } from "vitest";
import { callTool, harbourToolDefinitions, validateArgs, type ToolHandler } from "./index.ts";

const route = harbourToolDefinitions[1].inputSchema;
const good = { category: "billing", priority: "high", reason: "Customer was charged twice." };

describe("validateArgs", () => {
  test("accepts arguments that match the schema and returns them", () => {
    expect(validateArgs(route, good)).toEqual({ ok: true, value: good });
    expect(validateArgs(route, { ...good, slaHours: 24 })).toEqual({ ok: true, value: { ...good, slaHours: 24 } });
  });

  test("rejects anything that is not an object", () => {
    for (const args of [null, "billing", 3, [good]]) expect(validateArgs(route, args)).toEqual({ ok: false, errors: ["arguments must be an object"] });
  });

  test("lists missing required properties in the schema's order", () => {
    expect(validateArgs(route, { reason: "Customer was charged twice." })).toEqual({
      ok: false,
      errors: ['missing required property "category"', 'missing required property "priority"'],
    });
  });

  test("checks types, including integers", () => {
    expect(validateArgs(route, { ...good, priority: 2 })).toEqual({ ok: false, errors: ['"priority" must be a string'] });
    expect(validateArgs(route, { ...good, slaHours: 2.5 })).toEqual({ ok: false, errors: ['"slaHours" must be an integer'] });
    expect(validateArgs(route, { ...good, slaHours: "24" })).toEqual({ ok: false, errors: ['"slaHours" must be an integer'] });
  });

  test("checks enum, minLength, minimum and maximum", () => {
    expect(validateArgs(route, { ...good, category: "sales" })).toEqual({
      ok: false,
      errors: ['"category" must be one of: billing, access, data, bug, other'],
    });
    expect(validateArgs(route, { ...good, reason: "refund" })).toEqual({ ok: false, errors: ['"reason" must have at least 10 characters'] });
    expect(validateArgs(route, { ...good, slaHours: 0 })).toEqual({ ok: false, errors: ['"slaHours" must be at least 1'] });
    expect(validateArgs(route, { ...good, slaHours: 96 })).toEqual({ ok: false, errors: ['"slaHours" must be at most 72'] });
  });

  test("rejects unexpected properties when additionalProperties is false", () => {
    expect(validateArgs(route, { ...good, assignee: "sam" })).toEqual({ ok: false, errors: ['unexpected property "assignee"'] });
  });

  test("allows unexpected properties when the schema does not forbid them", () => {
    const open = { type: "object" as const, properties: { q: { type: "string" as const } } };
    expect(validateArgs(open, { q: "x", extra: true })).toEqual({ ok: true, value: { q: "x", extra: true } });
  });

  test("reports every problem: missing first, then each argument in order", () => {
    expect(validateArgs(route, { priority: "asap", extra: 1, reason: "short" })).toEqual({
      ok: false,
      errors: [
        'missing required property "category"',
        '"priority" must be one of: low, normal, high, urgent',
        'unexpected property "extra"',
        '"reason" must have at least 10 characters',
      ],
    });
  });
});

describe("callTool", () => {
  const routed: unknown[] = [];
  const handlers: Record<string, ToolHandler> = {
    lookup_account: ({ customer }) => {
      if (customer === "Unknown Ltd") throw new Error("no such customer");
      return { plan: "business" };
    },
    route_ticket: (args) => (routed.push(args), "routed"),
  };

  test("runs the handler with valid arguments", async () => {
    expect(await callTool(harbourToolDefinitions, handlers, "route_ticket", good)).toEqual({ ok: true, result: "routed" });
    expect(routed).toEqual([good]);
  });

  test("never runs the handler when the arguments are invalid", async () => {
    routed.length = 0;
    expect(await callTool(harbourToolDefinitions, handlers, "route_ticket", { category: "billing" })).toEqual({
      ok: false,
      error: 'Invalid arguments for route_ticket: missing required property "priority"; missing required property "reason"',
    });
    expect(routed).toEqual([]);
  });

  test("reports an unknown tool", async () => {
    expect(await callTool(harbourToolDefinitions, handlers, "delete_account", {})).toEqual({ ok: false, error: "Unknown tool: delete_account" });
  });

  test("turns a handler error into a message instead of throwing", async () => {
    expect(await callTool(harbourToolDefinitions, handlers, "lookup_account", { customer: "Unknown Ltd" })).toEqual({
      ok: false,
      error: "lookup_account failed: no such customer",
    });
  });
});
