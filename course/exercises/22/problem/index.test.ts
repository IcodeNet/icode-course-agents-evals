import { describe, expect, test } from "vitest";
import { createClient, toAgentTools, type Send } from "./index.ts";
import { harbourServer, serve } from "./server.ts";

/** An in-memory transport: every message goes straight to the server, and the test keeps a log of both directions. */
function inMemory() {
  const log: { sent: unknown; reply: unknown }[] = [];
  const send: Send = async (raw) => {
    const reply = await serve(harbourServer, raw);
    log.push({ sent: JSON.parse(raw), reply: reply === null ? null : JSON.parse(reply) });
    return reply;
  };
  return { send, log };
}

describe("createClient", () => {
  test("connect sends initialize, then the initialized notification", async () => {
    const { send, log } = inMemory();
    const info = await createClient(send).connect();
    expect(info.serverInfo).toEqual({ name: "harbour-support", version: "1.0.0" });
    expect(log.map((entry) => entry.sent)).toEqual([
      {
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "harbour-triage", version: "1.0.0" } },
      },
      { jsonrpc: "2.0", method: "notifications/initialized" },
    ]);
    expect(log[1].reply).toBeNull();
  });

  test("numbers requests from 1 and returns each result", async () => {
    const { send, log } = inMemory();
    const client = createClient(send);
    await client.connect();
    const tools = await client.listTools();
    expect(tools.map((t) => t.name)).toEqual(["lookup_account", "kb_count"]);
    expect(await client.callTool("kb_count", {})).toEqual({ content: [{ type: "text", text: "2 articles" }] });
    expect(log.map((entry) => (entry.sent as { id?: number }).id)).toEqual([1, undefined, 2, 3]);
    expect(log[2].sent).toEqual({ jsonrpc: "2.0", id: 2, method: "tools/list" });
    expect(log[3].sent).toEqual({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "kb_count", arguments: {} } });
  });

  test("throws on an error response, with its code and message", async () => {
    const client = createClient(inMemory().send);
    await expect(client.callTool("delete_customer", {})).rejects.toThrow("MCP error -32602: Unknown tool: delete_customer");
    await expect(client.request("prompts/list")).rejects.toThrow("MCP error -32601: Method not found");
  });

  test("refuses a server that agrees a protocol version the client does not speak", async () => {
    const send: Send = async (raw) =>
      JSON.stringify({ jsonrpc: "2.0", id: JSON.parse(raw).id, result: { protocolVersion: "2024-11-05", capabilities: {}, serverInfo: { name: "old", version: "0" } } });
    await expect(createClient(send).connect()).rejects.toThrow("Unsupported protocol version: 2024-11-05");
  });

  test("refuses a reply whose id does not match the request", async () => {
    const send: Send = async () => JSON.stringify({ jsonrpc: "2.0", id: 99, result: {} });
    await expect(createClient(send).request("ping")).rejects.toThrow("Response id 99 does not match request 1");
  });

  test("throws when a request gets no reply", async () => {
    const send: Send = async () => null;
    await expect(createClient(send).request("ping")).rejects.toThrow("No response to ping");
  });
});

describe("toAgentTools", () => {
  test("gives the agent one handler per MCP tool that returns the tool's text", async () => {
    const client = createClient(inMemory().send);
    await client.connect();
    const tools = toAgentTools(client, await client.listTools());
    expect(Object.keys(tools)).toEqual(["lookup_account", "kb_count"]);
    expect(await tools.lookup_account({ customer: "Tidewater Foods" })).toBe('{"plan":"business","status":"active"}');
  });

  test("rejects with the tool's message when the result is an error", async () => {
    const client = createClient(inMemory().send);
    const tools = toAgentTools(client, await client.listTools());
    await expect(tools.lookup_account({ customer: "Quayside" })).rejects.toThrow("no such customer: Quayside");
  });

  test("joins several text items with newlines and skips other content", async () => {
    const send: Send = async (raw) =>
      JSON.stringify({
        jsonrpc: "2.0",
        id: JSON.parse(raw).id,
        result: { content: [{ type: "text", text: "line 1" }, { type: "image" }, { type: "text", text: "line 2" }] },
      });
    const tools = toAgentTools(createClient(send), [{ name: "report", description: "", inputSchema: {} }]);
    expect(await tools.report({})).toBe("line 1\nline 2");
  });
});
