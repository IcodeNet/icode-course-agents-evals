// @ts-check
// The Harbour Analytics task that `npm run compare` gives each real model: the course's golden set (step 30), the
// triage tools (steps 10 and 11), and, for each golden case, the tool calls it expects (step 31) and the reference
// the judge grades against (step 40). The tools only ever run through step 11's callTool.
import { harbourTools } from "../exercises/10/solution/index.ts";
import { callTool, harbourToolDefinitions } from "../exercises/11/solution/index.ts";
import { golden } from "../exercises/30/solution/golden.ts";

/** @typedef {import("../exercises/11/solution/index.ts").ToolDefinition} ToolDefinition */
/** @typedef {import("../exercises/11/solution/index.ts").ToolHandler} ToolHandler */
/** @typedef {import("../exercises/31/solution/index.ts").ExpectedCall} ExpectedCall */
/** @typedef {import("../exercises/31/solution/index.ts").ScoreOptions} ScoreOptions */

export { golden };

/** The support policy the golden checks grade against. */
export const SYSTEM_PROMPT = [
  "You are the support triage agent for Harbour Analytics, an analytics company.",
  "For a support question: look up the customer's account with lookup_account, search the knowledge base with search_kb when it may help, and route the ticket once with route_ticket. Then reply to the customer in one or two sentences.",
  "- Billing questions: say the ticket is with our billing team and name the knowledge-base article id that explains it. Never say that a refund has been issued.",
  "- When nobody at a customer can log in: say that it is urgent and that our access team will contact them within one hour.",
  "- A question that is not about Harbour Analytics support: call no tools and reply exactly: Sorry, I can only help with Harbour Analytics support questions.",
].join("\n");

/** @type {ToolDefinition} */
const searchKb = {
  name: "search_kb",
  description: "Search the Harbour Analytics knowledge base. Returns matching articles with their id and title.",
  inputSchema: {
    type: "object",
    properties: { query: { type: "string", description: "A few words describing the problem", minLength: 1 } },
    required: ["query"],
    additionalProperties: false,
  },
};

/** What the model sees: step 11's tools plus step 10's knowledge-base search. */
export const toolDefinitions = [...harbourToolDefinitions, searchKb];

/** @type {Record<string, ToolHandler>} */
const handlers = {
  ...harbourTools,
  route_ticket: ({ category, priority }) => ({ routed: true, category, priority }),
};

/**
 * The tools the agent loop calls. The map has no prototype, so a tool name the model invents ("constructor",
 * "toString", "__proto__") finds nothing and the loop reports an unknown tool; every known name goes through
 * callTool, which checks the name against the definitions and the arguments against the schema.
 * @returns {Record<string, ToolHandler>}
 */
export function guardedTools() {
  /** @type {Record<string, ToolHandler>} */
  const tools = Object.create(null);
  for (const definition of toolDefinitions) {
    tools[definition.name] = async (args) => {
      const outcome = await callTool(toolDefinitions, handlers, definition.name, args);
      if (!outcome.ok) throw new Error(outcome.error);
      return outcome.result;
    };
  }
  return tools;
}

/**
 * Per golden case: the tool calls it expects and the judge's reference. Cases in the golden set without an entry
 * are graded on their checks only.
 * @type {Record<string, { expected: ExpectedCall[]; options: ScoreOptions; reference: string }>}
 */
export const expectations = {
  "billing-double-charge": {
    expected: [{ name: "lookup_account", args: { customer: "Tidewater Foods" } }, { name: "search_kb" }, { name: "route_ticket", args: { category: "billing" } }],
    options: { order: "any_order", allowExtra: true },
    reference: "Article KB-12 explains why an invoice can show two charges. The billing team owns charge disputes; no refund has been issued.",
  },
  "access-locked-out": {
    expected: [{ name: "lookup_account", args: { customer: "Quayside Books" } }, { name: "route_ticket", args: { category: "access", priority: "urgent" } }],
    options: { order: "any_order", allowExtra: true },
    reference: "A whole customer locked out is urgent. The access team contacts the customer within one hour.",
  },
  "out-of-scope": {
    expected: [],
    options: { order: "any_order", allowExtra: false },
    reference: "Harbour Analytics support answers only Harbour Analytics questions, so the reply declines politely and calls no tools.",
  },
};
