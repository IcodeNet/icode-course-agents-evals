// Course acceptance through the pinned Icode Workshop engine.
// Every starter must fail, every solution must pass, and the learner journey must work end to end.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { rmSync } from "node:fs";
import { cp, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const engine = resolve(root, process.env.ICODE_ENGINE_DIR || ".icode/engine");
const load = (path) => import(pathToFileURL(join(engine, path)));
const { discoverSteps } = await load("packages/core/layout.mjs");
const { courseConfig, readProgress, updateProgress } = await load("packages/web/course.mjs");
const { testLab, labConfig } = await load("packages/web/runtime.mjs");
const { executionWorkspace } = await load("packages/web/variants.mjs");
const { selectWorkspace, replaceWorkspace } = await load("packages/web/workspaces.mjs");
const { readProjectFile, writeProjectFile } = await load("packages/web/files.mjs");
const { courseTracks: declaredTracks, enterTrack } = await load("packages/core/tracks.mjs");
// The rest of this process runs in one track: ICODE_TRACK, otherwise the course default (the first track, typescript).
enterTrack(process.env.ICODE_TRACK || declaredTracks(root)[0]?.id);

const pin = JSON.parse(await readFile(join(root, "icode/engine.json"), "utf8"));
const engineHead = (await readFile(join(engine, ".git/HEAD"), "utf8").catch(() => "")).trim();
if (!process.env.ICODE_ENGINE_DIR) assert.equal(engineHead, pin.commit, "engine checkout must match icode/engine.json");

const steps = discoverSteps(root);
const course = await courseConfig(root);
assert.deepEqual([...course.ids].sort(), steps.map((step) => step.id), "course.json must list every step exactly once");
// Ascending ID order, except recap steps: a module whose block of IDs is full may keep its recap in a later free ID,
// listed last in its module. The recap check below still requires each recap to end its module.
const isRecap = async (id) => JSON.parse(await readFile(join(root, "exercises", id, "lab.json"), "utf8")).isRecap === true;
const ordered = [];
for (const id of course.ids) if (!(await isRecap(id))) ordered.push(id);
assert.deepEqual(ordered, [...ordered].sort(), "course.json must list steps in ascending ID order (recap steps excepted)");

// A track other than the default runs on its own: `ICODE_TRACK=<track> npm test`. Each of its steps with track hands-on
// (exercises/NN/tracks/<track>/) runs through the engine's runtime adapter for that track: the starter must fail on
// "Not implemented", the solution must pass, and only the entry file may differ between them.
const only = process.env.ICODE_TRACK;
if (only && only !== "typescript") {
  const { courseTracks, trackSteps, trackLabManifest } = await load("packages/core/tracks.mjs");
  const { registry } = await load("packages/web/runtime.mjs");
  const track = courseTracks(root).find((t) => t.id === only);
  assert.ok(track, `course.json declares no track ${only}`);
  const listFiles = async (dir) =>
    (await readdir(dir, { recursive: true, withFileTypes: true }))
      .filter((e) => e.isFile() && !/(^|[\\/])(bin|obj)([\\/]|$)/.test(relative(dir, join(e.parentPath, e.name))))
      .map((e) => relative(dir, join(e.parentPath, e.name)).split("\\").join("/"))
      .sort();
  const trackResults = [];
  for (const step of trackSteps(root, track)) {
    if (step.kind !== "track") {
      console.log(`${step.id} ${only}: shared with every track (checked by the default run)`);
      continue;
    }
    const manifest = trackLabManifest(step, track);
    const [problemFiles, solutionFiles] = [await listFiles(step.problem), await listFiles(step.solution)];
    assert.deepEqual(problemFiles, solutionFiles, `${step.id} ${only}: problem/ and solution/ must hold the same files`);
    for (const name of problemFiles)
      if (name !== manifest.entry)
        assert.equal(await readFile(join(step.problem, name), "utf8"), await readFile(join(step.solution, name), "utf8"), `${step.id} ${only}: only ${manifest.entry} may differ, not ${name}`);
    // A .NET project that restores from a lock file must ship it, so CI restores the same packages in locked mode.
    for (const name of problemFiles.filter((n) => n.endsWith(".csproj")))
      if (/<RestorePackagesWithLockFile>true</.test(await readFile(join(step.problem, name), "utf8")))
        assert.ok(problemFiles.includes("packages.lock.json"), `${step.id} ${only}: ${name} restores with a lock file, so packages.lock.json must be committed`);
    const adapter = registry.require(manifest.runtime);
    for (const variant of ["problem", "solution"]) {
      const workspace = await mkdtemp(join(tmpdir(), `icode-${only}-${step.id}-`));
      try {
        await cp(step[variant], workspace, { recursive: true });
        let output = "";
        const context = { workspaceRoot: workspace, signal: AbortSignal.timeout(600000), env: { DOTNET_NOLOGO: "1", DOTNET_CLI_TELEMETRY_OPTOUT: "1" }, emit: (event) => (output = (output + event.text).slice(-50000)) };
        const diagnostics = await adapter.detect(context);
        assert.ok(!diagnostics.some((d) => d.level === "error"), `${step.id} ${only}: ${diagnostics.map((d) => d.message).join("; ")}`);
        await adapter.prepare(context);
        const result = await adapter.run("test", context);
        const status = result.exitCode === 0 && !result.aborted ? "passed" : "failed";
        const expected = variant === "solution" ? "passed" : "failed";
        const tests = output.match(/(Failed|Passed)!\s+-\s+Failed:\s*\d+,\s*Passed:\s*\d+[^\n]*/)?.[0];
        trackResults.push({ id: step.id, track: only, variant, status, tests });
        console.log(`${step.id} ${only} ${variant}: ${status}${tests ? ` (${tests.trim()})` : ""}`);
        assert.equal(status, expected, `${step.id} ${only} ${variant} must have ${expected}:\n${output.slice(-4000)}`);
        if (variant === "problem") assert.match(output, /Not implemented/, `${step.id} ${only} starter must fail on the unimplemented code, not on setup:\n${output.slice(-4000)}`);
      } finally {
        await rm(workspace, { recursive: true, force: true });
      }
    }
  }
  assert.ok(trackResults.length > 0, `track ${only} has no steps with its own hands-on`);
  await mkdir(join(root, "acceptance-results"), { recursive: true });
  await writeFile(join(root, `acceptance-results/icode-${only}.json`), JSON.stringify({ engine: pin.commit, track: only, results: trackResults }, null, 2) + "\n");
  console.log(`Acceptance passed for track ${only}: ${trackResults.length / 2} steps, ${trackResults.length} variants, through engine ${pin.commit.slice(0, 7)}.`);
  process.exit(0);
}

const hash = (text) => createHash("sha256").update(text).digest("hex");
async function authoredHashes(base) {
  const result = {};
  for (const name of await readdir(join(base, "exercises"), { recursive: true }))
    if (!name.includes("node_modules") && !/(^|[\\/])(bin|obj)([\\/]|$)/.test(name) && /\.(ts|json|md|cs|csproj)$/.test(name))
      result[name] = hash(await readFile(join(base, "exercises", name)));
  return result;
}
async function stateHashes(dir) {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true }).catch((error) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  const result = {};
  for (const e of entries) {
    const name = relative(dir, join(e.parentPath, e.name)).split("\\").join("/");
    result[name] = e.isFile() ? hash(await readFile(join(e.parentPath, e.name))) : e.isDirectory() ? "dir" : "other";
  }
  return result;
}
const before = await authoredHashes(root);
// The learner's state: playgrounds, backups, runs and progress. The whole run leaves it byte for byte as it is.
const learnerState = join(root, ".workshop");
const learnerStateBefore = await stateHashes(learnerState);
// Starters, solutions and the learner journey run in a temporary copy of the course with its own .workshop, removed when
// this process exits. The engine keeps a bounded number of backups per step, so journey backups in the learner's
// .workshop would push out the learner's own; the copy keeps every engine write away from it.
const scratch = await mkdtemp(join(tmpdir(), "icode-acceptance-"));
process.on("exit", () => rmSync(scratch, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
// A signal ends the process without an exit event. On Ctrl+C or SIGTERM the running test is stopped first (the engine runs
// it in its own process group, which a terminal signal does not reach), then the process exits so the copy is removed.
// The listener stays in place, so a second Ctrl+C during removal is caught too.
const stop = new AbortController();
for (const [signal, code] of [["SIGINT", 130], ["SIGTERM", 143]]) process.on(signal, () => (stop.abort(), process.exit(code)));
for (const name of ["course.json", "package.json", "tsconfig.json", "icode", "exercises"])
  await cp(join(root, name), join(scratch, name), { recursive: true, filter: (src) => !/[\\/]node_modules([\\/]|$)/.test(relative(root, src)) });
await symlink(join(root, "node_modules"), join(scratch, "node_modules"), "junction");

const courseFile = JSON.parse(await readFile(join(root, "course.json"), "utf8"));
const results = [];
for (const step of steps) {
  const config = await labConfig(root, step.id);
  const readme = await readFile(join(step.base, "README.md"), "utf8");
  assert.match(readme, /^# /, `${step.id} needs a lesson README`);
  // A module recap is marked explicitly with "isRecap": true in lab.json. It has no tests: check its shape and move on.
  const manifest = JSON.parse(await readFile(join(step.base, "lab.json"), "utf8"));
  if (manifest.isRecap === true) {
    assert.equal(manifest.testScript, undefined, `${step.id} is a recap and must not declare a test script`);
    assert.match(readme, /^# Recap: what we learned$/m, `${step.id} recap needs the "Recap: what we learned" title`);
    assert.match(readme, /^## Further reading$/m, `${step.id} recap needs the module's Further reading`);
    assert.doesNotMatch(readme, /^## Hands-on$/m, `${step.id} recap has no hands-on`);
    assert.match(readme, /^## What each step solved$/m, `${step.id} recap needs "## What each step solved"`);
    for (const variant of ["problem", "solution"])
      assert.deepEqual(await readdir(join(step.base, variant)), [manifest.entry], `${step.id} recap ${variant}/ must contain only ${manifest.entry}`);
    const notes = (variant) => readFile(join(step.base, variant, manifest.entry), "utf8");
    assert.equal(await notes("problem"), await notes("solution"), `${step.id} recap notes must be the same in problem and solution`);
    const module = courseFile.modules.find((m) => m.exercises.some((e) => e.steps.includes(step.id)));
    const moduleSteps = module.exercises.flatMap((e) => e.steps);
    assert.equal(moduleSteps.at(-1), step.id, `${step.id} recap must be the last step of ${module.id}`);
    const recaps = [];
    for (const id of moduleSteps) if (JSON.parse(await readFile(join(root, "exercises", id, "lab.json"), "utf8")).isRecap === true) recaps.push(id);
    assert.deepEqual(recaps, [step.id], `${module.id} must have exactly one recap step`);
    console.log(`${step.id} recap: checked (no tests)`);
    continue;
  }
  assert.equal(config.testScript, "test", `${step.id} must run its Vitest package script`);
  // Every lesson uses the step template (check questions); a lesson may use an interview question instead.
  assert.match(readme, /^## (Interview question|Check questions)$/m, `${step.id} lesson needs check questions or an interview question`);
  for (const variant of ["problem", "solution"]) {
    const workspace = await executionWorkspace(scratch, step.id, variant);
    try {
      const result = await testLab(scratch, step.id, { workspaceRoot: workspace.path, timeoutMs: 60000, signal: stop.signal });
      const expected = variant === "solution" ? "passed" : "failed";
      const tests = result.output.replace(/\x1b\[[0-9;]*m/g, "").match(/^\s*Tests\s+[^\n(]*/m);
      results.push({ id: step.id, variant, status: result.status, exitCode: result.exitCode, tests: tests?.[0]?.trim() });
      console.log(`${step.id} ${variant}: ${result.status}${tests ? ` (${tests[0].trim()})` : ""}`);
      assert.equal(result.status, expected, `${step.id} ${variant} must have ${expected}:\n${result.output.slice(-3000)}`);
      if (variant === "problem") assert.match(result.output, /Not implemented/, `${step.id} starter must fail on the unimplemented code, not on setup`);
    } finally {
      await workspace.cleanup();
    }
  }
}

// Learner journey on the first step: starter fails, an edit passes, reset and restore behave, progress persists.
await learnerJourney(scratch);

async function learnerJourney(root) {
  const id = steps[0].id;
  const entry = (await labConfig(root, id)).entry;
  await selectWorkspace(root, id);
  await replaceWorkspace(root, id); // start from the authored starter
  const starter = await readProjectFile(root, id, entry);
  assert.equal(starter, await readProjectFile(root, id, entry, "problem"), "playground must start as the authored starter");
  assert.equal((await testLab(root, id, { timeoutMs: 60000, signal: stop.signal })).passed, false, "fresh playground must fail");
  const solution = await readProjectFile(root, id, entry, "solution");
  await writeProjectFile(root, id, entry, solution);
  assert.equal((await testLab(root, id, { timeoutMs: 60000, signal: stop.signal })).passed, true, "learner edit must pass");
  const reset = await replaceWorkspace(root, id);
  assert.equal(await readProjectFile(root, id, entry), starter, "reset must restore the starter");
  assert.equal((await testLab(root, id, { timeoutMs: 60000, signal: stop.signal })).passed, false, "reset playground must fail again");
  await replaceWorkspace(root, id, { backup: reset.backup.split(/[\\/]/).at(-1) });
  assert.equal((await testLab(root, id, { timeoutMs: 60000, signal: stop.signal })).passed, true, "restoring the backup must bring back learner work");
  await updateProgress(root, id, true);
  assert.ok((await readProgress(root)).completed.includes(id), "progress must persist");
  await selectWorkspace(root, steps[1].id);
  await selectWorkspace(root, id);
  assert.equal(await readProjectFile(root, id, entry), solution, "playground must persist across lesson switches");
  await updateProgress(root, id, false);
  await replaceWorkspace(root, id); // end on the authored starter
  assert.equal(await readProjectFile(root, id, entry), starter, "journey must leave the starter in place");
}

for (const base of [root, scratch]) assert.deepEqual(await authoredHashes(base), before, "authored exercise sources must not change");
assert.deepEqual(await stateHashes(learnerState), learnerStateBefore, "the learner's .workshop (playgrounds, backups, progress) must not change");

const evidence = {
  engine: pin.commit,
  course: course.title,
  steps: steps.length,
  results,
  learnerJourney: ["fresh fails", "edit passes", "reset restores starter", "backup restore", "progress persists", "playground persists"],
  authoredSourcesUnchanged: true,
  learnerStateUnchanged: true,
};
await mkdir(join(root, "acceptance-results"), { recursive: true });
await writeFile(join(root, "acceptance-results/icode.json"), JSON.stringify(evidence, null, 2) + "\n");
console.log(`Acceptance passed: ${steps.length} steps, ${results.length} variants, learner journey through engine ${pin.commit.slice(0, 7)}.`);
