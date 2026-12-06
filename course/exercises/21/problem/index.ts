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
  // TODO: protocol errors (error(id, { code: ERRORS.invalidParams.code, message })):
  // - params.name is not a string:        "Invalid params: name is required"
  // - no tool has that name:              "Unknown tool: <name>"
  // - arguments present but not an object: "Invalid params: arguments must be an object"
  // Tool errors (result(id, { content: [{ type: "text", text }], isError: true })):
  // - checkArguments finds problems:      "Invalid arguments: <problems joined with '; '>" (the handler does not run)
  // - the handler throws:                 its error message
  // Success: result(id, { content: [{ type: "text", text }] }) where text is the result itself when it is a
  // string, otherwise JSON.stringify(result). Arguments default to {}.
  throw new Error("Not implemented: callTool");
}

/** The server's single entry point: one raw message in, one raw response out, or null for a notification. */
export async function serve(server: ServerDefinition, raw: string): Promise<string | null> {
  // TODO: parse the raw message. Invalid: return the error response as JSON. Notification: return null.
  // Request: tools/call goes to callTool, anything else to handleRequest. Return the response as JSON.
  throw new Error("Not implemented: serve");
}
