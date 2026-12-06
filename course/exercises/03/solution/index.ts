// Example step: replace this exercise with your course's first topic.

/** The longest slug slugify returns. */
export const MAX_LENGTH = 60;

/**
 * Turns a title into a URL slug: lower case, accents removed, every run of other characters replaced by one "-",
 * no "-" at either end, and at most MAX_LENGTH characters, cut at a "-" when one is close enough.
 */
export function slugify(title: string): string {
  const slug = title
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (!slug) throw new Error("Nothing to slugify");
  if (slug.length <= MAX_LENGTH) return slug;
  const cut = slug.slice(0, MAX_LENGTH);
  if (slug[MAX_LENGTH] === "-") return cut;
  const lastDash = cut.lastIndexOf("-");
  return (lastDash >= MAX_LENGTH / 2 ? cut.slice(0, lastDash) : cut).replace(/-+$/, "");
}
