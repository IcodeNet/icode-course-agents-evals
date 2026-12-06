// A complete MCP tool server: tools/call with the two kinds of error, and one entry point for every raw message.
import { ERRORS, checkArguments, error, handleRequest, isObject, parseMessage, result } from "./protocol.ts";
import type { JsonRpcId, Params, Response, ServerDefinition } from "./protocol.ts";

export { harbourServer } from "./protocol.ts";

/** Text content: the form a tool result takes in tools/call. */
export interface TextContent {
  type: "text";
  text: string;
}

/**
 * Answers a tools/call request. Problems with the request itself (no tool name, an unknown tool) are protocol
 * errors. Problems while running the tool (bad arguments, a handler that throws) are results with isError: true.
 */
export async function callTool(server: ServerDefinition, id: JsonRpcId, params: Params): Promise<Response> {
  if (typeof params.name !== "string") return error(id, { code: ERRORS.invalidParams.code, message: "Invalid params: name is required" });
  const tool = server.tools.find((t) => t.name === params.name);
  if (!tool) return error(id, { code: ERRORS.invalidParams.code, message: `Unknown tool: ${params.name}` });
  if (params.arguments !== undefined && !isObject(params.arguments))
    return error(id, { code: ERRORS.invalidParams.code, message: "Invalid params: arguments must be an object" });
  const args = (params.arguments as Record<string, unknown> | undefined) ?? {};
  const text = (value: string, isError: boolean) => {
    const content: TextContent[] = [{ type: "text", text: value }];
    return result(id, isError ? { content, isError: true } : { content });
  };
  const problems = checkArguments(tool.inputSchema, args);
  if (problems.length) return text(`Invalid arguments: ${problems.join("; ")}`, true);
  try {
    const value = await tool.handler(args);
    return text(typeof value === "string" ? value : JSON.stringify(value), false);
  } catch (e) {
    return text(e instanceof Error ? e.message : String(e), true);
  }
}

/** The server's single entry point: one raw message in, one raw response out, or null for a notification. */
export async function serve(server: ServerDefinition, raw: string): Promise<string | null> {
  const message = parseMessage(raw);
  if (message.kind === "invalid") return JSON.stringify(message.response);
  if (message.kind === "notification") return null;
  const response = message.method === "tools/call" ? await callTool(server, message.id, message.params) : handleRequest(server, message);
  return JSON.stringify(response);
}
