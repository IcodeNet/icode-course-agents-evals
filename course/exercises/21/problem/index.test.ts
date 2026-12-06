import { describe, expect, test } from "vitest";
import { callTool, harbourServer, serve } from "./index.ts";

describe("callTool", () => {
  test("runs the tool and returns its result as JSON text content", async () => {
    expect(await callTool(harbourServer, 1, { name: "lookup_account", arguments: { customer: "Tidewater Foods" } })).toEqual({
      jsonrpc: "2.0",
      id: 1,
      result: { content: [{ type: "text", text: '{"plan":"business","status":"active"}' }] },
    });
  });

  test("returns a string result as it is, and treats missing arguments as {}", async () => {
    expect(await callTool(harbourServer, 2, { name: "kb_count" })).toEqual({
      jsonrpc: "2.0",
      id: 2,
      result: { content: [{ type: "text", text: "2 articles" }] },
    });
  });

  test("an unknown tool or a missing name is a protocol error", async () => {
    expect(await callTool(harbourServer, 3, { name: "delete_customer", arguments: {} })).toEqual({
      jsonrpc: "2.0",
      id: 3,
      error: { code: -32602, message: "Unknown tool: delete_customer" },
    });
    expect(await callTool(harbourServer, 4, { arguments: {} })).toEqual({
      jsonrpc: "2.0",
      id: 4,
      error: { code: -32602, message: "Invalid params: name is required" },
    });
    expect(await callTool(harbourServer, 5, { name: "kb_count", arguments: "all" })).toEqual({
      jsonrpc: "2.0",
      id: 5,
      error: { code: -32602, message: "Invalid params: arguments must be an object" },
    });
  });

  test("invalid arguments are a tool error the model can read, and the handler does not run", async () => {
    expect(await callTool(harbourServer, 6, { name: "lookup_account", arguments: { customer: 42 } })).toEqual({
      jsonrpc: "2.0",
      id: 6,
      result: { content: [{ type: "text", text: 'Invalid arguments: "customer" must be a string' }], isError: true },
    });
    expect(await callTool(harbourServer, 7, { name: "lookup_account", arguments: {} })).toEqual({
      jsonrpc: "2.0",
      id: 7,
      result: { content: [{ type: "text", text: 'Invalid arguments: missing required property "customer"' }], isError: true },
    });
  });

  test("a handler that throws is a tool error with its message", async () => {
    expect(await callTool(harbourServer, 8, { name: "lookup_account", arguments: { customer: "Quayside" } })).toEqual({
      jsonrpc: "2.0",
      id: 8,
      result: { content: [{ type: "text", text: "no such customer: Quayside" }], isError: true },
    });
  });
});

describe("serve", () => {
  test("takes one raw message and returns one raw response", async () => {
    const reply = await serve(harbourServer, '{"jsonrpc":"2.0","id":10,"method":"tools/call","params":{"name":"kb_count"}}');
    expect(JSON.parse(reply ?? "")).toEqual({ jsonrpc: "2.0", id: 10, result: { content: [{ type: "text", text: "2 articles" }] } });
  });

  test("routes every other method to the step 2.1 handler", async () => {
    const reply = await serve(harbourServer, '{"jsonrpc":"2.0","id":"r1","method":"tools/list"}');
    expect(JSON.parse(reply ?? "").result.tools.map((t: { name: string }) => t.name)).toEqual(["lookup_account", "kb_count"]);
  });

  test("returns null for a notification", async () => {
    expect(await serve(harbourServer, '{"jsonrpc":"2.0","method":"notifications/initialized"}')).toBeNull();
  });

  test("returns the error response for a message it cannot use", async () => {
    expect(JSON.parse((await serve(harbourServer, "not json")) ?? "")).toEqual({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } });
  });

  test("runs a whole session in-process: initialize, initialized, list, call", async () => {
    const session = [
      '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-11-25","capabilities":{},"clientInfo":{"name":"test","version":"0"}}}',
      '{"jsonrpc":"2.0","method":"notifications/initialized"}',
      '{"jsonrpc":"2.0","id":2,"method":"tools/list"}',
      '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"lookup_account","arguments":{"customer":"Tidewater Foods"}}}',
    ];
    const replies = [];
    for (const message of session) replies.push(await serve(harbourServer, message));
    expect(replies[1]).toBeNull();
    expect(replies.filter((r) => r !== null).map((r) => JSON.parse(r as string).id)).toEqual([1, 2, 3]);
    expect(JSON.parse(replies[3] as string).result.isError).toBeUndefined();
  });
});
