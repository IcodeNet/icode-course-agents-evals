// What an MCP server exposes: JSON-RPC 2.0 messages for the lifecycle, tools and resources.

export type JsonRpcId = string | number;
export type Params = Record<string, unknown>;

export type Parsed =
  | { kind: "request"; id: JsonRpcId; method: string; params: Params }
  | { kind: "notification"; method: string; params: Params }
  | { kind: "invalid"; response: ErrorResponse };

export interface ErrorResponse {
  jsonrpc: "2.0";
  id: JsonRpcId | null;
  error: { code: number; message: string };
}

export interface ResultResponse {
  jsonrpc: "2.0";
  id: JsonRpcId;
  result: Record<string, unknown>;
}

export type Response = ResultResponse | ErrorResponse;

export interface ServerTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  handler: (args: Record<string, unknown>) => unknown;
}

export interface ServerResource {
  uri: string;
  name: string;
  description?: string;
  mimeType: string;
  text: string;
}

export interface ServerDefinition {
  name: string;
  version: string;
  tools: ServerTool[];
  resources: ServerResource[];
}

/** JSON-RPC 2.0 error codes, and the MCP code for a missing resource. */
export const ERRORS = {
  parse: { code: -32700, message: "Parse error" },
  invalidRequest: { code: -32600, message: "Invalid Request" },
  methodNotFound: { code: -32601, message: "Method not found" },
  invalidParams: { code: -32602, message: "Invalid params" },
  resourceNotFound: { code: -32002, message: "Resource not found" },
} as const;

/** Protocol versions this server speaks, newest first. */
export const SUPPORTED_VERSIONS = ["2025-11-25"];

export const harbourServer: ServerDefinition = {
  name: "harbour-support",
  version: "1.0.0",
  tools: [
    {
      name: "lookup_account",
      description: "Look up a customer's plan and account status by customer name.",
      inputSchema: { type: "object", properties: { customer: { type: "string" } }, required: ["customer"] },
      handler: ({ customer }) => (customer === "Tidewater Foods" ? { plan: "business", status: "active" } : { error: "no such customer" }),
    },
  ],
  resources: [
    {
      uri: "harbour://policies/priority",
      name: "Priority policy",
      description: "How support sets ticket priority",
      mimeType: "text/markdown",
      text: "# Priority\n\n- urgent: no customer can log in\n- high: billing errors\n- normal: everything else",
    },
    { uri: "harbour://kb/KB-12", name: "Why an invoice shows two charges", mimeType: "text/plain", text: "A pending authorisation can look like a second charge." },
  ],
};

const error = (id: JsonRpcId | null, e: { code: number; message: string }): ErrorResponse => ({ jsonrpc: "2.0", id, error: { ...e } });
const result = (id: JsonRpcId, value: Record<string, unknown>): ResultResponse => ({ jsonrpc: "2.0", id, result: value });
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Parses one incoming message into a request, a notification (no id), or an error response to send back. */
export function parseMessage(raw: string): Parsed {
  let message: unknown;
  try {
    message = JSON.parse(raw);
  } catch {
    return { kind: "invalid", response: error(null, ERRORS.parse) };
  }
  const id = isObject(message) && (typeof message.id === "string" || typeof message.id === "number") ? message.id : null;
  if (
    !isObject(message) ||
    message.jsonrpc !== "2.0" ||
    typeof message.method !== "string" ||
    ("params" in message && !isObject(message.params)) ||
    ("id" in message && id === null)
  )
    return { kind: "invalid", response: error(id, ERRORS.invalidRequest) };
  const params = (message.params as Params | undefined) ?? {};
  return id === null ? { kind: "notification", method: message.method, params } : { kind: "request", id, method: message.method, params };
}

/** Answers initialize, ping, tools/list, resources/list and resources/read. Anything else is "Method not found". */
export function handleRequest(server: ServerDefinition, request: { id: JsonRpcId; method: string; params: Params }): Response {
  const { id, method, params } = request;
  switch (method) {
    case "initialize": {
      const asked = params.protocolVersion;
      const protocolVersion = typeof asked === "string" && SUPPORTED_VERSIONS.includes(asked) ? asked : SUPPORTED_VERSIONS[0];
      return result(id, { protocolVersion, capabilities: { tools: {}, resources: {} }, serverInfo: { name: server.name, version: server.version } });
    }
    case "ping":
      return result(id, {});
    case "tools/list":
      return result(id, { tools: server.tools.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) });
    case "resources/list":
      return result(id, { resources: server.resources.map(({ text: _text, ...listed }) => listed) });
    case "resources/read": {
      if (typeof params.uri !== "string") return error(id, ERRORS.invalidParams);
      const found = server.resources.find((r) => r.uri === params.uri);
      if (!found) return error(id, ERRORS.resourceNotFound);
      return result(id, { contents: [{ uri: found.uri, mimeType: found.mimeType, text: found.text }] });
    }
    default:
      return error(id, ERRORS.methodNotFound);
  }
}
