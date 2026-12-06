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

function typeError(name: string, schema: PropertySchema, value: unknown): string | undefined {
  const ok =
    schema.type === "integer"
      ? Number.isInteger(value)
      : schema.type === "number"
        ? typeof value === "number" && Number.isFinite(value)
        : typeof value === schema.type;
  if (!ok) return `"${name}" must be ${schema.type === "integer" ? "an" : "a"} ${schema.type}`;
  if (schema.enum && !schema.enum.includes(value as string | number)) return `"${name}" must be one of: ${schema.enum.join(", ")}`;
  if (schema.minLength !== undefined && (value as string).length < schema.minLength)
    return `"${name}" must have at least ${schema.minLength} characters`;
  if (schema.minimum !== undefined && (value as number) < schema.minimum) return `"${name}" must be at least ${schema.minimum}`;
  if (schema.maximum !== undefined && (value as number) > schema.maximum) return `"${name}" must be at most ${schema.maximum}`;
  return undefined;
}

/**
 * Checks arguments against a schema. Errors come in this order: missing required properties (in `required` order),
 * then one error per property of `args` (in its own order) for the first rule it breaks.
 */
export function validateArgs(schema: ObjectSchema, args: unknown): Validation {
  if (typeof args !== "object" || args === null || Array.isArray(args)) return { ok: false, errors: ["arguments must be an object"] };
  const record = args as Record<string, unknown>;
  const errors: string[] = [];
  for (const name of schema.required ?? []) if (!(name in record)) errors.push(`missing required property "${name}"`);
  for (const [name, value] of Object.entries(record)) {
    const property = schema.properties[name];
    if (!property) {
      if (schema.additionalProperties === false) errors.push(`unexpected property "${name}"`);
      continue;
    }
    const error = typeError(name, property, value);
    if (error) errors.push(error);
  }
  return errors.length ? { ok: false, errors } : { ok: true, value: record };
}

/** Finds the tool, checks the arguments, then runs the handler. Never throws: failures come back as text. */
export async function callTool(
  definitions: readonly ToolDefinition[],
  handlers: Record<string, ToolHandler>,
  name: string,
  args: unknown,
): Promise<CallOutcome> {
  const definition = definitions.find((d) => d.name === name);
  const handler = handlers[name];
  if (!definition || !handler) return { ok: false, error: `Unknown tool: ${name}` };
  const checked = validateArgs(definition.inputSchema, args);
  if (!checked.ok) return { ok: false, error: `Invalid arguments for ${name}: ${checked.errors.join("; ")}` };
  try {
    return { ok: true, result: await handler(checked.value) };
  } catch (error) {
    return { ok: false, error: `${name} failed: ${error instanceof Error ? error.message : String(error)}` };
  }
}
