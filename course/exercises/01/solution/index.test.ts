import { describe, expect, test } from "vitest";
import { keywordCategory, parseTicket, type Ticket } from "./index.ts";

const ticket = (subject: string, body = ""): Ticket => ({ id: "T-1", customer: "Tidewater Foods", subject, body });

describe("parseTicket", () => {
  test("returns a ticket with every field trimmed", () => {
    expect(parseTicket({ id: " T-100 ", customer: "Tidewater Foods", subject: " Invoice ", body: "Charged twice\n" })).toEqual({
      id: "T-100",
      customer: "Tidewater Foods",
      subject: "Invoice",
      body: "Charged twice",
    });
  });

  test("ignores fields it does not know", () => {
    expect(parseTicket({ id: "T-1", customer: "A", subject: "S", body: "B", channel: "email" })).toEqual({
      id: "T-1",
      customer: "A",
      subject: "S",
      body: "B",
    });
  });

  test("rejects input that is not an object", () => {
    for (const raw of [null, "T-1", 42, ["T-1"]]) expect(() => parseTicket(raw)).toThrow("Invalid ticket: not an object");
  });

  test("names the first missing, blank or non-text field", () => {
    expect(() => parseTicket({ customer: "A", subject: "S", body: "B" })).toThrow("Invalid ticket: id");
    expect(() => parseTicket({ id: "T-1", customer: "   ", subject: "S", body: "B" })).toThrow("Invalid ticket: customer");
    expect(() => parseTicket({ id: "T-1", customer: "A", subject: 7, body: "B" })).toThrow("Invalid ticket: subject");
    expect(() => parseTicket({ id: "T-1", customer: "A", subject: "S" })).toThrow("Invalid ticket: body");
  });
});

describe("keywordCategory", () => {
  test("finds a keyword in the subject or the body, ignoring case", () => {
    expect(keywordCategory(ticket("Question about my INVOICE"))).toBe("billing");
    expect(keywordCategory(ticket("Help", "I am locked out after three tries"))).toBe("access");
    expect(keywordCategory(ticket("CSV export is empty"))).toBe("data");
    expect(keywordCategory(ticket("The page shows a 500"))).toBe("bug");
  });

  test("uses the order of KEYWORDS when several categories match", () => {
    expect(keywordCategory(ticket("Refund for the export add-on"))).toBe("billing");
    expect(keywordCategory(ticket("Login page shows an error"))).toBe("access");
  });

  test("returns other when nothing matches", () => {
    expect(keywordCategory(ticket("Can we book a training session?"))).toBe("other");
  });

  test("misses a ticket that means billing but uses none of its words", () => {
    // The baseline's blind spot, and the reason the course builds an agent and measures it.
    expect(keywordCategory(ticket("Why did you take money twice this month?"))).toBe("other");
  });
});
