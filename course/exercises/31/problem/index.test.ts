import { describe, expect, test } from "vitest";
import { callMatches, extractToolCalls, scoreToolCalls, type ExpectedCall, type Message, type ToolCall } from "./index.ts";

const call = (id: string, name: string, args: Record<string, unknown> = {}): ToolCall => ({ id, name, args });
const lookup = call("1", "lookup_account", { customer: "Tidewater Foods" });
const search = call("2", "search_kb", { query: "two charges", limit: 3 });
const route = call("3", "route_ticket", { category: "billing", priority: "high", reason: "Charged twice for March." });

describe("extractToolCalls", () => {
  test("collects tool calls from assistant messages in order", () => {
    const transcript: Message[] = [
      { role: "user", content: "Charged twice" },
      { role: "assistant", content: "", toolCalls: [lookup, search] },
      { role: "tool", toolCallId: "1", content: "{}" },
      { role: "tool", toolCallId: "2", content: "[]" },
      { role: "assistant", content: "Routing." , toolCalls: [route] },
      { role: "assistant", content: "Done." },
    ];
    expect(extractToolCalls(transcript)).toEqual([lookup, search, route]);
  });
});

describe("callMatches", () => {
  test("matches on name alone when no arguments are expected", () => {
    expect(callMatches({ name: "search_kb" }, search)).toBe(true);
    expect(callMatches({ name: "lookup_account" }, search)).toBe(false);
  });

  test("checks only the arguments the case cares about", () => {
    expect(callMatches({ name: "route_ticket", args: { category: "billing" } }, route)).toBe(true);
    expect(callMatches({ name: "route_ticket", args: { category: "access" } }, route)).toBe(false);
    expect(callMatches({ name: "route_ticket", args: { slaHours: 4 } }, route)).toBe(false);
  });

  test("compares nested values by content", () => {
    const tagged = call("4", "tag", { labels: ["vip", { team: "billing" }] });
    expect(callMatches({ name: "tag", args: { labels: ["vip", { team: "billing" }] } }, tagged)).toBe(true);
    expect(callMatches({ name: "tag", args: { labels: ["vip"] } }, tagged)).toBe(false);
  });
});

describe("scoreToolCalls", () => {
  const expected: ExpectedCall[] = [{ name: "lookup_account" }, { name: "route_ticket", args: { category: "billing", priority: "high" } }];

  test("passes when every expected call is made and nothing else", () => {
    expect(scoreToolCalls(expected, [lookup, route], { order: "in_order", allowExtra: false })).toEqual({
      pass: true,
      precision: 1,
      recall: 1,
      missing: [],
      unexpected: [],
    });
  });

  test("extra calls lower precision, and fail the case unless allowed", () => {
    const strict = scoreToolCalls(expected, [lookup, search, route], { order: "in_order", allowExtra: false });
    expect(strict).toMatchObject({ pass: false, recall: 1, missing: [], unexpected: ["search_kb"] });
    expect(strict.precision).toBeCloseTo(2 / 3);
    expect(scoreToolCalls(expected, [lookup, search, route], { order: "in_order", allowExtra: true }).pass).toBe(true);
  });

  test("a wrong argument is a missing call and an unexpected one", () => {
    const wrong = call("9", "route_ticket", { category: "access", priority: "high", reason: "Locked out of the account." });
    expect(scoreToolCalls(expected, [lookup, wrong], { order: "in_order", allowExtra: true })).toEqual({
      pass: false,
      precision: 0.5,
      recall: 0.5,
      missing: ["route_ticket"],
      unexpected: ["route_ticket"],
    });
  });

  test("in_order requires matches in the expected order; any_order does not", () => {
    expect(scoreToolCalls(expected, [route, lookup], { order: "in_order", allowExtra: false })).toMatchObject({
      pass: false,
      missing: ["route_ticket"],
      unexpected: ["route_ticket"],
    });
    expect(scoreToolCalls(expected, [route, lookup], { order: "any_order", allowExtra: false }).pass).toBe(true);
  });

  test("each actual call matches at most one expected call", () => {
    const twice: ExpectedCall[] = [{ name: "search_kb" }, { name: "search_kb" }];
    expect(scoreToolCalls(twice, [search], { order: "any_order", allowExtra: false })).toMatchObject({ pass: false, recall: 0.5, missing: ["search_kb"] });
  });

  test("no calls expected and none made is a pass with perfect scores", () => {
    expect(scoreToolCalls([], [], { order: "in_order", allowExtra: false })).toEqual({ pass: true, precision: 1, recall: 1, missing: [], unexpected: [] });
  });

  test("calls made when none were expected fail a strict case", () => {
    expect(scoreToolCalls([], [route], { order: "any_order", allowExtra: false })).toEqual({
      pass: false,
      precision: 0,
      recall: 1,
      missing: [],
      unexpected: ["route_ticket"],
    });
  });
});
