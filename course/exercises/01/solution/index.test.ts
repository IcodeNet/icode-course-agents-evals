import { test } from "vitest";
import assert from "node:assert/strict";
import { MINIMUM_NODE, atLeast, parseVersion } from "./index.ts";

test("parseVersion reads node, npm and git version strings", () => {
  assert.deepEqual(parseVersion("v22.13.0"), [22, 13, 0]);
  assert.deepEqual(parseVersion("10.9.2"), [10, 9, 2]);
  assert.deepEqual(parseVersion("git version 2.47.1"), [2, 47, 1]);
});

test("parseVersion treats a missing patch as 0", () => {
  assert.deepEqual(parseVersion("24.1"), [24, 1, 0]);
});

test("parseVersion rejects text without a version", () => {
  assert.throws(() => parseVersion("not installed"), /Not a version: not installed/);
});

test("atLeast accepts the same version and newer ones", () => {
  assert.equal(atLeast([22, 13, 0], MINIMUM_NODE), true);
  assert.equal(atLeast([22, 13, 1], MINIMUM_NODE), true);
  assert.equal(atLeast([23, 0, 0], MINIMUM_NODE), true);
});

test("atLeast compares numbers, not text", () => {
  assert.equal(atLeast([22, 9, 9], MINIMUM_NODE), false, "9 < 13 even though '9' > '1' as text");
  assert.equal(atLeast([21, 99, 0], MINIMUM_NODE), false);
});
