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
  let nextId = 1;
  const client: Client = {
    async request(method, params) {
      const id = nextId++;
      const raw = await send(JSON.stringify(params === undefined ? { jsonrpc: "2.0", id, method } : { jsonrpc: "2.0", id, method, params }));
      if (raw === null) throw new Error(`No response to ${method}`);
      const reply = JSON.parse(raw) as { id: unknown; result?: Record<string, unknown>; error?: { code: number; message: string } };
      if (reply.id !== id) throw new Error(`Response id ${String(reply.id)} does not match request ${id}`);
      if (reply.error) throw new Error(`MCP error ${reply.error.code}: ${reply.error.message}`);
      return reply.result ?? {};
    },
    async connect() {
      const result = (await client.request("initialize", {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: {},
        clientInfo: CLIENT_INFO,
      })) as unknown as InitializeResult;
      if (result.protocolVersion !== PROTOCOL_VERSION) throw new Error(`Unsupported protocol version: ${result.protocolVersion}`);
      await send(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }));
      return result;
    },
    async listTools() {
      return (await client.request("tools/list")).tools as ToolInfo[];
    },
    async callTool(name, args) {
      return (await client.request("tools/call", { name, arguments: args })) as unknown as CallToolResult;
    },
  };
  return client;
}

/**
 * Wraps MCP tools as agent tool handlers. Each handler calls the tool and resolves with its text content (text items
 * joined with newlines). A result with isError rejects with that text, so the agent loop reports it to the model.
 */
export function toAgentTools(client: Client, tools: readonly ToolInfo[]): Record<string, ToolHandler> {
  return Object.fromEntries(
    tools.map((tool) => [
      tool.name,
      async (args: Record<string, unknown>) => {
        const result = await client.callTool(tool.name, args);
        const text = result.content
          .filter((c) => c.type === "text")
          .map((c) => c.text ?? "")
          .join("\n");
        if (result.isError) throw new Error(text);
        return text;
      },
    ]),
  );
}
