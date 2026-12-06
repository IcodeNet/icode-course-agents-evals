// Harbour Analytics support tickets: the data model the triage agent works on, and a keyword baseline it must beat.

export type Category = "billing" | "access" | "data" | "bug" | "other";

export interface Ticket {
  id: string;
  customer: string;
  subject: string;
  body: string;
}

/** Keyword rules for the baseline, checked in this order. The first category with a matching keyword wins. */
export const KEYWORDS: ReadonlyArray<[Exclude<Category, "other">, readonly string[]]> = [
  ["billing", ["invoice", "refund", "charge", "billing", "payment"]],
  ["access", ["password", "log in", "login", "locked", "sso", "2fa"]],
  ["data", ["export", "csv", "import", "dashboard", "report"]],
  ["bug", ["error", "crash", "broken", "500", "bug"]],
];

const FIELDS = ["id", "customer", "subject", "body"] as const;

/** Checks that raw input is a ticket with four non-empty text fields, and returns it with each field trimmed. */
export function parseTicket(raw: unknown): Ticket {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) throw new Error("Invalid ticket: not an object");
  const record = raw as Record<string, unknown>;
  const ticket: Partial<Ticket> = {};
  for (const field of FIELDS) {
    const value = record[field];
    if (typeof value !== "string" || value.trim() === "") throw new Error(`Invalid ticket: ${field}`);
    ticket[field] = value.trim();
  }
  return ticket as Ticket;
}

/** The baseline: the first category in KEYWORDS whose keyword appears in the subject or body, ignoring case. */
export function keywordCategory(ticket: Ticket): Category {
  const text = `${ticket.subject} ${ticket.body}`.toLowerCase();
  for (const [category, words] of KEYWORDS) {
    if (words.some((word) => text.includes(word))) return category;
  }
  return "other";
}
