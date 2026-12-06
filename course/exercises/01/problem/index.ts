// Example step: replace this exercise with your course's own orientation hands-on.
export type Version = [number, number, number];

/** The oldest Node.js release this course supports. */
export const MINIMUM_NODE: Version = [22, 13, 0];

/** Reads `major.minor[.patch]` from text such as "v22.13.0" or "git version 2.47.1". */
export function parseVersion(text: string): Version {
  // TODO: find the first major.minor[.patch] in the text; a missing patch is 0. Throw "Not a version: <text>" otherwise.
  throw new Error("Not implemented: parseVersion");
}

/** True when `version` is the same as or newer than `minimum`, comparing each part as a number. */
export function atLeast(version: Version, minimum: Version): boolean {
  // TODO: compare major, then minor, then patch.
  throw new Error("Not implemented: atLeast");
}
