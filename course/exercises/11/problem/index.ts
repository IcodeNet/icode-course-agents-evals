// Tool schemas: describe each tool's arguments with a JSON Schema subset, and check the model's arguments against it.

export interface PropertySchema {
  type: "string" | "number" | "integer" | "boolean";
  description?: string;
  enum?: readonly (string | number)[];
  minLength?: number;
  minimum?: number;
  maximum?: number;
}

export interface ObjectSchema {
  type: "object";
  properties: Record<string, PropertySchema>;
  required?: readonly string[];
  additionalProperties?: false;
}

export interface ToolDefinition {
  name: string;
  description: string;
  inputSchema: ObjectSchema;
}

export type Validation = { ok: true; value: Record<string, unknown> } | { ok: false; errors: string[] };

export type CallOutcome = { ok: true; result: unknown } | { ok: false; error: string };

export type ToolHandler = (args: Record<string, unknown>) => unknown | Promise<unknown>;

/** The Harbour Analytics triage tools, as the model sees them. */
export const harbourToolDefinitions: ToolDefinition[] = [
  {
    name: "lookup_account",
    description: "Look up a customer's plan, seat count and account status by customer name.",
    inputSchema: {
      type: "object",
      properties: { customer: { type: "string", description: "Exact customer name", minLength: 1 } },
      required: ["customer"],
      additionalProperties: false,
    },
  },
  {
    name: "route_ticket",
    description: "Send the ticket to a team with a priority and a short reason. Call once, when you are sure.",
    inputSchema: {
      type: "object",
      properties: {
        category: { type: "string", enum: ["billing", "access", "data", "bug", "other"] },
        priority: { type: "string", enum: ["low", "normal", "high", "urgent"] },
        reason: { type: "string", description: "One sentence a person can check", minLength: 10 },
        slaHours: { type: "integer", minimum: 1, maximum: 72 },
      },
      required: ["category", "priority", "reason"],
      additionalProperties: false,
    },
  },
];

/**
 * Checks arguments against a schema. Errors come in this order: missing required properties (in `required` order),
 * then one error per property of `args` (in its own order) for the first rule it breaks.
 */
export function validateArgs(schema: ObjectSchema, args: unknown): Validation {
  // TODO: return { ok: false, errors: ["arguments must be an object"] } for anything but a plain object.
  // Then collect errors, in this order:
  // 1. 'missing required property "<name>"' for each name in schema.required that args lacks;
  // 2. for each [name, value] of Object.entries(args):
  //    - no schema for it: 'unexpected property "<name>"' when additionalProperties is false, otherwise skip it;
  //    - otherwise the FIRST rule it breaks, checked in this order:
  //      type      '"<name>" must be a string' (or 'an integer'; integers use Number.isInteger)
  //      enum      '"<name>" must be one of: a, b, c'
  //      minLength '"<name>" must have at least N characters'
  //      minimum   '"<name>" must be at least N'
  //      maximum   '"<name>" must be at most N'
  // Return { ok: true, value: args } when there are no errors.
  throw new Error("Not implemented: validateArgs");
}

/** Finds the tool, checks the arguments, then runs the handler. Never throws: failures come back as text. */
export async function callTool(
  definitions: readonly ToolDefinition[],
  handlers: Record<string, ToolHandler>,
  name: string,
  args: unknown,
): Promise<CallOutcome> {
  // TODO: never throw. Return { ok: false, error } for:
  // - no definition or handler:  "Unknown tool: <name>"
  // - invalid arguments:         "Invalid arguments for <name>: <errors joined with '; '>"
  // - the handler throws:        "<name> failed: <error message>"
  // Otherwise await the handler and return { ok: true, result }.
  throw new Error("Not implemented: callTool");
}
