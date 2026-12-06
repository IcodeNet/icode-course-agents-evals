// Example step: replace this exercise with your course's own orientation hands-on.
export type Version = [number, number, number];

/** The oldest Node.js release this course supports. */
export const MINIMUM_NODE: Version = [22, 13, 0];

/** Reads `major.minor[.patch]` from text such as "v22.13.0" or "git version 2.47.1". */
export function parseVersion(text: string): Version {
  const match = /(\d+)\.(\d+)(?:\.(\d+))?/.exec(text);
  if (!match) throw new Error(`Not a version: ${text}`);
  return [Number(match[1]), Number(match[2]), Number(match[3] ?? 0)];
}

/** True when `version` is the same as or newer than `minimum`, comparing each part as a number. */
export function atLeast(version: Version, minimum: Version): boolean {
  for (let i = 0; i < 3; i++) {
    if (version[i] !== minimum[i]) return version[i] > minimum[i];
  }
  return true;
}
