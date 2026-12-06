// Example step: replace this exercise with your course's first topic.

/** The longest slug slugify returns. */
export const MAX_LENGTH = 60;

/**
 * Turns a title into a URL slug: lower case, accents removed, every run of other characters replaced by one "-",
 * no "-" at either end, and at most MAX_LENGTH characters, cut at a "-" when one is close enough.
 */
export function slugify(title: string): string {
  // TODO: normalise to NFKD and drop combining marks, lower-case, replace runs of anything but a-z and 0-9 with "-",
  // trim "-" from both ends, then shorten to MAX_LENGTH. Throw "Nothing to slugify" when the result is empty.
  throw new Error("Not implemented: slugify");
}
