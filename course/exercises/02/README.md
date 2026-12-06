# Recap: what we learned

> **Example recap.** Replace it with the recap of your own Module 0, and keep the headings.

Module 0 sets up the habit the rest of the course depends on: a specification you can run. This recap goes back over the module's step: the problem it solves, how the course handles it, and what a team does at work.

There is no hands-on in this step. `notes.md` is yours to fill in.

## What each step solved

### 0.1 · How this course works

- **The problem.** "It works on my machine" is not evidence, and a version check that compares text lets an older release through.
- **Our approach.** Tests as the specification, starters that fail with `Not implemented`, and a version check that compares each part as a number.
- **In production?** Yes. Teams pin the versions they need in one place (`engines` in `package.json`, a dev container image) and check them in CI and in setup scripts, with messages that say what to run next.

## Check questions

```question
id: recap-evidence
prompt: A teammate says a change "works". What does this course treat as evidence that it does?
answer: A test or command you can run, with its output, such as the step's tests passing or `npm run doctor` reporting ready.
explanation: >-
  A statement can be wrong without anyone noticing. A test result can be rerun by anyone, so it is the evidence that
  counts.
```

```question
id: recap-pin
prompt: Where should the minimum Node.js version for a project be written down?
options:
  - In each script that needs it
  - Once, in a place tools read (engines in package.json, the dev container image), and checked in CI
  - Only in the README
answer: Once, in a place tools read (engines in package.json, the dev container image), and checked in CI
explanation: >-
  One source of truth that tools read stays correct. Copies drift, and a README sentence cannot fail a build.
```

## Further reading

- [Node.js releases](https://nodejs.org/en/about/previous-releases)
- [Vitest: getting started](https://vitest.dev/guide/)
- Icode Workshop course authoring: `docs/course-authoring.md` in the [engine repository](https://github.com/IcodeNet/Icode-workshop)

**Next:** Module 1 starts the first topic.
