import { describe, expect, test } from "vitest";
import { handleRequest, harbourServer, parseMessage } from "./index.ts";

describe("parseMessage", () => {
  test("reads a request with an id, method and params", () => {
    expect(parseMessage('{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}')).toEqual({
      kind: "request",
      id: 1,
      method: "tools/list",
      params: {},
    });
    expect(parseMessage('{"jsonrpc":"2.0","id":"a-7","method":"ping"}')).toEqual({ kind: "request", id: "a-7", method: "ping", params: {} });
  });

  test("reads a message without an id as a notification", () => {
    expect(parseMessage('{"jsonrpc":"2.0","method":"notifications/initialized"}')).toEqual({
      kind: "notification",
      method: "notifications/initialized",
      params: {},
    });
  });

  test("answers text that is not JSON with a parse error and a null id", () => {
    expect(parseMessage("{oops")).toEqual({ kind: "invalid", response: { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } } });
  });

  test("answers a malformed message with Invalid Request, keeping a usable id", () => {
    const invalid = (id: string | number | null) => ({ kind: "invalid", response: { jsonrpc: "2.0", id, error: { code: -32600, message: "Invalid Request" } } });
    expect(parseMessage("[1,2]")).toEqual(invalid(null));
    expect(parseMessage('{"jsonrpc":"1.0","id":3,"method":"ping"}')).toEqual(invalid(3));
    expect(parseMessage('{"jsonrpc":"2.0","id":4}')).toEqual(invalid(4));
    expect(parseMessage('{"jsonrpc":"2.0","id":5,"method":"ping","params":[1]}')).toEqual(invalid(5));
    expect(parseMessage('{"jsonrpc":"2.0","id":null,"method":"ping"}')).toEqual(invalid(null));
  });
});

describe("handleRequest", () => {
  const ask = (method: string, params: Record<string, unknown> = {}) => handleRequest(harbourServer, { id: 9, method, params });

  test("initialize agrees a protocol version and says what the server offers", () => {
    expect(ask("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "0" } })).toEqual({
      jsonrpc: "2.0",
      id: 9,
      result: {
        protocolVersion: "2025-06-18",
        capabilities: { tools: {}, resources: {} },
        serverInfo: { name: "harbour-support", version: "1.0.0" },
      },
    });
  });

  test("initialize offers the newest supported version when the client asks for one it does not know", () => {
    expect(ask("initialize", { protocolVersion: "1999-01-01" })).toMatchObject({ result: { protocolVersion: "2025-06-18" } });
  });

  test("ping returns an empty result", () => {
    expect(ask("ping")).toEqual({ jsonrpc: "2.0", id: 9, result: {} });
  });

  test("tools/list shows each tool's definition but never its handler", () => {
    const response = ask("tools/list");
    expect(response).toEqual({
      jsonrpc: "2.0",
      id: 9,
      result: { tools: [{ name: "lookup_account", description: harbourServer.tools[0].description, inputSchema: harbourServer.tools[0].inputSchema }] },
    });
  });

  test("resources/list lists resources without their content", () => {
    expect(ask("resources/list")).toEqual({
      jsonrpc: "2.0",
      id: 9,
      result: {
        resources: [
          { uri: "harbour://policies/priority", name: "Priority policy", description: "How support sets ticket priority", mimeType: "text/markdown" },
          { uri: "harbour://kb/KB-12", name: "Why an invoice shows two charges", mimeType: "text/plain" },
        ],
      },
    });
  });

  test("resources/read returns the content of one resource", () => {
    expect(ask("resources/read", { uri: "harbour://kb/KB-12" })).toEqual({
      jsonrpc: "2.0",
      id: 9,
      result: { contents: [{ uri: "harbour://kb/KB-12", mimeType: "text/plain", text: "A pending authorisation can look like a second charge." }] },
    });
  });

  test("resources/read reports a missing uri and an unknown resource", () => {
    expect(ask("resources/read")).toEqual({ jsonrpc: "2.0", id: 9, error: { code: -32602, message: "Invalid params" } });
    expect(ask("resources/read", { uri: "harbour://kb/none" })).toEqual({ jsonrpc: "2.0", id: 9, error: { code: -32002, message: "Resource not found" } });
  });

  test("an unknown method is Method not found", () => {
    expect(ask("prompts/list")).toEqual({ jsonrpc: "2.0", id: 9, error: { code: -32601, message: "Method not found" } });
  });
});
