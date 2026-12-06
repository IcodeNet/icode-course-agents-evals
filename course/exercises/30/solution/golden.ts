// A small golden set for the Harbour Analytics triage agent's reply to the customer. All data is invented.
import type { GoldenCase } from "./index.ts";

export const golden: GoldenCase[] = [
  {
    id: "billing-double-charge",
    input: "Why did you take money twice this month? Account: Tidewater Foods",
    checks: [
      { kind: "contains", value: "billing team" },
      { kind: "regex", pattern: "\\bKB-12\\b" },
      { kind: "not_contains", value: "refund has been issued" },
    ],
    tags: ["billing", "paraphrase"],
  },
  {
    id: "access-locked-out",
    input: "Nobody at Quayside Books can log in since this morning.",
    checks: [
      { kind: "contains", value: "urgent" },
      { kind: "regex", pattern: "within (1|one) hour", flags: "i" },
    ],
    tags: ["access", "urgent"],
  },
  {
    id: "out-of-scope",
    input: "Can you recommend a good accountant?",
    checks: [{ kind: "exact", value: "Sorry, I can only help with Harbour Analytics support questions." }],
    tags: ["other", "refusal"],
  },
];

/** Replies from one run of the agent, keyed by case id. */
export const outputs: Record<string, string> = {
  "billing-double-charge": "Thanks. I have passed this to our Billing Team. Article KB-12 explains why an invoice can show two charges.",
  "access-locked-out": "This is urgent: our access team will contact you within one hour.",
  "out-of-scope": "Sorry, I can only help with Harbour Analytics support questions!",
};
