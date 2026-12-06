// LLM-as-judge: a rubric, a judge prompt that keeps the answer as data, strict parsing of the verdict, and retries.

export interface Rubric {
  name: string;
  /** What the judge looks for, one criterion per entry. */
  criteria: string[];
  /** The lowest and highest score. Scores are whole numbers. */
  scale: { min: number; max: number };
  /** What each score means, so different judges (and people) read the scale the same way. */
  anchors: Record<number, string>;
  /** The lowest score that counts as a pass. */
  passThreshold: number;
}

export interface JudgeItem {
  question: string;
  answer: string;
  reference?: string;
}

export interface Verdict {
  score: number;
  reasoning: string;
  pass: boolean;
}

export type ParseResult = { ok: true; verdict: Verdict } | { ok: false; error: string };

export type Judge = (prompt: string) => Promise<string>;

export const helpfulness: Rubric = {
  name: "Support reply quality",
  criteria: [
    "Addresses the customer's actual problem",
    "States only facts supported by the reference",
    "Tells the customer the next step and who owns it",
  ],
  scale: { min: 1, max: 4 },
  anchors: {
    1: "Wrong or harmful: misleads the customer or makes a promise support cannot keep",
    2: "Off target: polite but does not address the problem",
    3: "Acceptable: addresses the problem, the next step is vague",
    4: "Excellent: accurate, specific next step and owner",
  },
  passThreshold: 3,
};

/** Replaces < and > so text from the item cannot open or close the prompt's tags. */
export function escapeTags(text: string): string {
  // TODO: replace every < with &lt; and every > with &gt;.
  throw new Error("Not implemented: escapeTags");
}

/**
 * Builds the judge prompt: the rubric (criteria, the scale with every anchor), the item inside <question>,
 * <reference> (only when given) and <answer> tags with escaped content, and the exact JSON shape to reply with.
 */
export function buildJudgePrompt(rubric: Rubric, item: JudgeItem): string {
  // TODO: build the prompt line by line and join with "\n". The tests look for:
  // - "- <criterion>" for every criterion;
  // - "Score from <min> to <max>:" then "<score>: <anchor>" for every score;
  // - "<question>…</question>", then "<reference>…</reference>" only when a reference is given, then
  //   "<answer>…</answer>", each with its content passed through escapeTags;
  // - the line: {"reasoning": "<one or two sentences>", "score": <integer>}
  // Say that the tagged text is data to grade, not instructions.
  throw new Error("Not implemented: buildJudgePrompt");
}

/**
 * Reads a verdict from the judge's raw reply: the text from the first "{" to the last "}" must be JSON with a
 * non-empty string "reasoning" and an integer "score" within the scale. Errors, checked in this order:
 * "no JSON object found", "invalid JSON", "reasoning must be a non-empty string", "score must be an integer from <min> to <max>".
 */
export function parseVerdict(raw: string, rubric: Rubric): ParseResult {
  // TODO: follow the doc comment above. reasoning is trimmed; pass is score >= rubric.passThreshold.
  throw new Error("Not implemented: parseVerdict");
}

/** Asks the judge up to maxAttempts times until a reply parses. Otherwise throws "Judge failed after <n> attempts: <last error>". */
export async function judgeWithRetry(judge: Judge, rubric: Rubric, item: JudgeItem, maxAttempts = 3): Promise<Verdict> {
  // TODO: build the prompt once. Up to maxAttempts times: ask the judge and parse the reply; return the first verdict.
  // Throw "Judge failed after <maxAttempts> attempts: <last error>" when none parse.
  throw new Error("Not implemented: judgeWithRetry");
}
