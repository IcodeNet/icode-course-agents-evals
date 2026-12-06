# Authoring a course

A short guide to adding and changing steps in this course. The engine's own reference is `docs/course-authoring.md` in the [Icode Workshop repository](https://github.com/IcodeNet/Icode-workshop), with check questions in `docs/check-questions.md` and actions, indicators and sidecars in `docs/course-operations.md`.

All commands run in `course/`.

## How the course is laid out

```text
course/
  course.json              title, repository, tracks, modules and step order
  exercises/NN/
    lab.json               title, description, runtime, entry, test script
    README.md              the lesson
    problem/               failing starter, tests, package.json
    solution/              passing solution, the same tests, package.json
  icode/                   runner scripts and the engine pin (engine.json)
```

Learners see step numbers within each module (`0.1`, `1.1`): the number at the start of the module title, a dot, and the step's position in the module. Folder IDs are internal two-digit IDs, unique across the course.

## Add a module

1. Reserve a block of step IDs for it, with room to grow (for example `10`–`19` for Module 2).
2. Add the module to `modules` in `course/course.json`. Its title starts with its number: `"Module 2 · Evaluation"`.
3. Add its steps (below), ending with one recap.

## Add a step

1. Create `course/exercises/NN/` with:
   - `lab.json`: `schemaVersion` 1, `title`, `description`, `"runtime": "node"`, `"entry": "index.ts"`, `"testScript": "test"`, `"testArgs": ["--run"]`, and an optional one-line `task`.
   - `README.md`: `# <title>`, then `## Concept`, `## Theory`, `## Check questions` (3–5 `question` blocks), `## Hands-on` and `## Recap and next`.
   - `problem/index.ts`: every function to write throws `new Error("Not implemented: <name>")`.
   - `problem/index.test.ts`: Vitest tests that are the specification.
   - `problem/package.json`: `{ "private": true, "type": "module", "scripts": { "test": "vitest" } }`.
   - `solution/`: the same files, with a passing `index.ts`. The tests and `package.json` are identical to `problem/`.
2. List the step in its module in `course/course.json`, in ascending ID order, before the module's recap.
3. Check questions are fenced `question` blocks of YAML (`prompt`, optional `options`, `answer`, `explanation`, optional `id`). Quote a value that contains `: `, or rephrase it. Prefer the option text as the `answer`, and give each question a stable `id`.

## Add a recap

Each module ends with exactly one recap step:

- `lab.json` has `"isRecap": true`, `"entry": "notes.md"`, a `task`, and no `testScript`.
- `problem/` and `solution/` each hold only `notes.md`, with the same content.
- `README.md` is titled `# Recap: what we learned` and has `## What each step solved` (the problem, our approach, and what changes in production, per step), `## Check questions` and `## Further reading`, and no `## Hands-on`.

## Mark a paid step

A step that can cost money declares `cost` in `lab.json`, and the workshop shows a notice in its header before anything is created:

```json
"cost": { "kind": "paid-optional", "note": "The live tests use cloud resources that cost money. The offline tests are free.", "link": "Cloud set-up and shutdown" }
```

`kind` is `paid` (the step itself uses paid resources) or `paid-optional` (only its live tests do). The lesson states what is created, how it is charged, how to shut it down and how to verify nothing remains. Set-up and shutdown scripts run as course actions in `course.json`, with a typed confirmation for anything destructive, and an indicator banner shows while resources exist (see the engine's `docs/course-operations.md`). A free course has none of these.

A paid **course** (one sold rather than free) is a separate matter: its repository is private and its `LICENSE` is replaced before anything is published.

## Microsoft Learn boxes (optional)

A step may list up to three Microsoft Learn pages in `learn` in its `lab.json`. `npm run learn:write` renders them as a "Learn alongside" box before the check questions, and `npm run test:tools` checks every list and box.

## Validate and test

```sh
npm run validate        # structure, manifests and check questions
npm run typecheck       # every starter and solution
npm test                # starters fail on Not implemented, solutions pass, learner journey
npm run test:browser    # the real workshop UI in Chromium
npm run test:tools      # runner script unit tests
node --test ../scripts/check-links.test.mjs
node ../scripts/check-links.mjs --files exercises/NN/README.md   # links in one lesson
```

## Publish checklist

- [ ] The README checklist ("What to change") is done: title, repository URL, licence, Codespaces badge, mission.
- [ ] No example step remains, and no lesson says "Example step".
- [ ] CI is green on `main`: `verify`, `course` and link health.
- [ ] Every paid step declares `cost` and documents shutdown and verification.
- [ ] No secrets, personal data or real customer data; examples use synthetic data.
- [ ] Lessons are in the present tense.
- [ ] The learner review in [`learner-review-rubric.md`](learner-review-rubric.md) passes, with findings fixed or recorded.
- [ ] Free course: the repository is public and keeps the MIT licence. Paid course: the repository is private and carries its commercial licence.
