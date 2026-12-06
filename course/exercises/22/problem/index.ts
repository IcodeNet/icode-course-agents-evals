// The client side of MCP: connect, list tools, call them, and hand them to the agent loop as ordinary tools.

/** Sends one raw message and resolves with the raw reply, or null when there is none (a notification). */
export type Send = (raw: string) => Promise<string | null>;

export interface ToolInfo {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface CallToolResult {
  content: { type: string; text?: string }[];
  isError?: boolean;
}

export interface InitializeResult {
  protocolVersion: string;
  capabilities: Record<string, unknown>;
  serverInfo: { name: string; version: string };
}

export interface Client {
  request(method: string, params?: Record<string, unknown>): Promise<Record<string, unknown>>;
  connect(): Promise<InitializeResult>;
  listTools(): Promise<ToolInfo[]>;
  callTool(name: string, args: Record<string, unknown>): Promise<CallToolResult>;
}

export type ToolHandler = (args: Record<string, unknown>) => Promise<string>;

export const PROTOCOL_VERSION = "2025-06-18";
export const CLIENT_INFO = { name: "harbour-triage", version: "1.0.0" };

/** An MCP client over any `send` function. Request ids count up from 1. */
export function createClient(send: Send): Client {
  // TODO: keep a counter for request ids, starting at 1, and return a Client whose methods are:
  // - request(method, params): send { jsonrpc: "2.0", id, method, params } (leave params out when undefined).
  //   null reply: throw "No response to <method>"; reply id differs: throw "Response id <got> does not match request <id>";
  //   error reply: throw "MCP error <code>: <message>"; otherwise return the result.
  // - connect(): request initialize with { protocolVersion: PROTOCOL_VERSION, capabilities: {}, clientInfo: CLIENT_INFO };
  //   throw "Unsupported protocol version: <v>" if the server agreed another version; then send the
  //   notifications/initialized notification (no id) and return the initialize result.
  // - listTools(): the tools array from tools/list.
  // - callTool(name, args): the result of tools/call with { name, arguments: args }.
  throw new Error("Not implemented: createClient");
}

/**
 * Wraps MCP tools as agent tool handlers. Each handler calls the tool and resolves with its text content (text items
 * joined with newlines). A result with isError rejects with that text, so the agent loop reports it to the model.
 */
export function toAgentTools(client: Client, tools: readonly ToolInfo[]): Record<string, ToolHandler> {
  // TODO: return an object with one async handler per tool, keyed by tool name. Each handler calls client.callTool,
  // joins the text of every content item whose type is "text" with "\n", throws new Error(text) when isError
  // is true, and otherwise returns the text.
  throw new Error("Not implemented: toAgentTools");
}
