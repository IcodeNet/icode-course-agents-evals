import { test } from "vitest";
import assert from "node:assert/strict";
import { MAX_LENGTH, slugify } from "./index.ts";

test("lower-cases words and joins them with single dashes", () => {
  assert.equal(slugify("Hello World"), "hello-world");
  assert.equal(slugify("Ten   tips -- for  tests"), "ten-tips-for-tests");
});

test("drops punctuation and trims dashes from both ends", () => {
  assert.equal(slugify("  What's new? (Part 2)!  "), "what-s-new-part-2");
});

test("removes accents instead of dropping the letters", () => {
  assert.equal(slugify("Café crème brûlée"), "cafe-creme-brulee");
});

test("keeps long slugs within MAX_LENGTH and cuts at a word boundary", () => {
  const slug = slugify("A very long title that keeps going well past the limit a URL should carry today");
  assert.ok(slug.length <= MAX_LENGTH, `${slug.length} > ${MAX_LENGTH}`);
  assert.equal(slug, "a-very-long-title-that-keeps-going-well-past-the-limit-a-url");
  assert.ok(!slug.endsWith("-"));
  assert.equal(slugify("A very long title that keeps going well past the limit a URLs should carry"), "a-very-long-title-that-keeps-going-well-past-the-limit-a");
});

test("throws when nothing is left to slugify", () => {
  assert.throws(() => slugify("?!"), /Nothing to slugify/);
});
