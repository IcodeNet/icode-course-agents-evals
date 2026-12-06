# How this course works

> **Example step.** This step shows the shape every lesson in a course made from the template follows. Replace its
> content with your course's own orientation, and keep the headings.

## Concept

This course teaches one subject through short steps. Each step explains an idea, checks that you understood it, and then proves it in code: you make a failing starter pass its tests.

The course states its subject, who it is for and what you build here. Replace this paragraph with that.

```text
Module 0   Welcome: how the course works, and a recap
Module 1   Your first topic: one hands-on step, and a recap
```

Why it matters: a course that runs its own claims is easier to trust and easier to keep correct. Every hands-on step has tests, so "it works" is something you can check, not something you are told.

## Theory

**A step.** Each step is a folder with a lesson (this README), a starter (`problem/`, shown as **Starter**), tests and a reference solution (`solution/`, shown as **Solution**). You edit your own copy of the starter in **Your code**, and the tests run with **Run tests**. A starter always fails with `Not implemented: <function>`. Your job is to make it pass.

**Tests are the specification.** Read them before you write code. They are practice feedback, not grading: they are not tamper-proof and do not need to be.

**Your work is saved.** It lives in `.workshop/` in the course folder and survives restarts. **Reset your code to the starter** (in the **More actions** menu) restores the starter and keeps a backup. **Compare** shows your code next to the solution when you are stuck.

**Check questions.** Every step has a few questions. You answer first, then see the answer and why it is right.

**Recaps.** A module ends with a recap: what each step solved, what changes in production, and the module's further reading. A recap has no tests.

## Check questions

```question
id: starter-fails
prompt: 'You open a step and **Run tests** fails with "Not implemented: parseVersion". What does that tell you?'
options:
  - The workshop is broken and needs reinstalling
  - The step is set up correctly and is waiting for you to implement parseVersion
  - The tests are wrong
answer: The step is set up correctly and is waiting for you to implement parseVersion
explanation: >-
  Every starter fails on purpose, on the unimplemented function and not on setup. A starter that fails for any other
  reason, such as a missing module or a syntax error, is a real problem worth reporting.
```

```question
id: version-compare
prompt: Why does a version check compare 22.9 and 22.13 part by part as numbers, rather than as text?
options:
  - Text comparison is slower
  - As text, "22.9" sorts after "22.13" because "9" is greater than "1", so an older release would pass
  - Version strings cannot be compared as text in TypeScript
answer: As text, "22.9" sorts after "22.13" because "9" is greater than "1", so an older release would pass
explanation: >-
  Text compares character by character. Splitting the version into numbers and comparing major, then minor, then
  patch gives the order people mean.
```

```question
id: why-tests-first
prompt: Why does each hands-on step give you the tests before you write any code?
answer: The tests are the specification. They say exactly what the code must do, and they tell you, and anyone reviewing the course, when it does.
explanation: >-
  A test you can run is a claim you can check. Reading it first turns a vague task into a list of concrete cases,
  including the edge cases that are easy to miss.
```

## Hands-on

Write a small version check, the kind a setup script uses to say whether a machine is ready. Implement in `index.ts`:

- `parseVersion(text)` reads `major.minor[.patch]` from text such as `v22.13.0`, `10.9.2` or `git version 2.47.1`. A missing patch is `0`. Text without a version throws `Not a version: <text>`.
- `atLeast(version, minimum)` is true when `version` is the same as or newer than `minimum`, comparing major, then minor, then patch as numbers.

Then compare with the real thing: in a terminal in `course/`, run `npm run doctor`. It checks Node.js and npm for the workshop engine.

## Recap and next

You know how a step is built, where your work is kept and how to get unstuck, and you have written a version check that compares numbers, not text. **Next:** the Module 0 recap.
