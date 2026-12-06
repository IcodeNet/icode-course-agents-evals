// Browser acceptance: the real Icode UI serves this course, every lesson opens,
// and a learner can turn a failing playground into a passing one. Run in CI.
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { createServer } from "node:net";
import { join } from "node:path";

const root = new URL("..", import.meta.url).pathname;
// Anything the workshop keeps outside the checkout goes to a throwaway config directory, never the learner's own.
const configHome = await mkdtemp(join(tmpdir(), "icode-config-"));
const child = spawn(process.execPath, ["icode/run.mjs", "start"], { cwd: root, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, XDG_CONFIG_HOME: configHome, APPDATA: configHome } });
const closed = once(child, "close");
let logs = "";
for (const stream of [child.stdout, child.stderr]) stream.on("data", (x) => (logs = (logs + x).slice(-8000)));
const evidence = [];
let browser;

async function ready(url) {
  for (let i = 0; i < 150; i++) {
    try {
      if ((await fetch(url, { signal: AbortSignal.timeout(300) })).ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("Workshop did not start:\n" + logs);
}
async function until(check, message, attempts = 300) {
  for (let i = 0; i < attempts; i++) {
    if (await check()) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(message);
}
async function released(port) {
  const server = createServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });
  await new Promise((r) => server.close(r));
}

try {
  await mkdir(join(root, "acceptance-results"), { recursive: true });
  const course = JSON.parse(await readFile(join(root, "course.json"), "utf8"));
  const ids = course.modules.flatMap((m) => m.exercises.flatMap((e) => e.steps));
  await ready("http://127.0.0.1:5173/");
  browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  page.setDefaultTimeout(20000);
  await page.goto("http://127.0.0.1:5173/");

  // The course has tracks, so on first open the workbench asks for one. This test is the TypeScript track: choose it
  // explicitly. A checkout where a track is already selected skips the chooser and must have TypeScript selected.
  const chooser = page.getByRole("heading", { name: "Choose your track" });
  const expandAll = page.getByRole("button", { name: "Expand all modules" }).first();
  await chooser.or(expandAll).first().waitFor();
  if (await chooser.isVisible()) {
    await page.locator('button.track-card[data-track="typescript"]').click();
    await chooser.waitFor({ state: "detached" });
  }
  const selected = JSON.parse(await readFile(join(root, ".workshop/track.json"), "utf8").catch(() => "{}")).selected;
  assert.equal(selected, "typescript", "the browser test runs the TypeScript track (npm run track typescript)");

  // Modules start collapsed; open them all so every step is in the sidebar.
  await expandAll.click();
  // The sidebar's step buttons only; the course home outline renders the same rows.
  const lessons = page.locator('[id^="module-steps-"] button.exercise');
  await lessons.first().waitFor();
  assert.equal(await lessons.count(), ids.length, "sidebar must list every step");
  // The guided tour starts on the first step a learner opens, unless it was finished or skipped before (the
  // preference tourDone; this browser starts with no local storage). Its first stop sits beside the lesson, over the
  // workbench, so skip it the way a learner does before the journey, and check that it stays closed.
  const preferences = JSON.parse(await readFile(join(root, ".workshop/preferences.json"), "utf8").catch(() => "{}"));
  const tour = page.locator(".tour[role=dialog]");
  await lessons.first().click();
  if (preferences.ui?.tourDone !== true) {
    await tour.waitFor();
    await tour.getByRole("button", { name: "Skip tour", exact: true }).click();
  }
  await tour.waitFor({ state: "detached" });
  for (const [index, id] of ids.entries()) {
    const { title } = JSON.parse(await readFile(join(root, "exercises", id, "lab.json"), "utf8"));
    await lessons.nth(index).click();
    await until(async () => (await page.locator(".heading h1").textContent()) === title, `step ${id} heading must be "${title}"`);
    await page.locator(".lesson-panel").getByRole("heading", { name: /^(Interview question|Check questions)/ }).waitFor();
  }
  evidence.push(`All ${ids.length} lessons open with their title and their check questions or interview question`);

  // The learner journey runs on the first step of the course.
  const first = ids[0];
  const firstLab = JSON.parse(await readFile(join(root, "exercises", first, "lab.json"), "utf8"));
  const firstSolution = await readFile(join(root, "exercises", first, "solution", firstLab.entry), "utf8");
  await lessons.first().click();
  await until(async () => (await page.locator(".heading h1").textContent()) === firstLab.title, `step ${first} must reopen`);
  assert.equal(await tour.count(), 0, "the guided tour stays closed during the journey");
  const status = page.getByTestId("test-output").first();
  const runTests = page.getByRole("button", { name: "Run tests", exact: true });
  await until(() => runTests.isEnabled(), "Run tests must become available");
  await runTests.click();
  await until(async () => /^(PASS|FAIL)/.test((await status.textContent()) ?? ""), "tests must finish in the browser");
  assert.match((await status.textContent()) ?? "", /^FAIL[\s\S]*Not implemented/, "starter must fail on unimplemented code in the browser");
  evidence.push("Starter fails when tests run from the UI");

  const editor = page.getByRole("textbox", { name: "Your code editor" });
  for (let i = 0; !(await editor.isVisible()); i++) {
    if (i === 20) throw new Error("the Your code editor did not open");
    await page.getByRole("tab", { name: "Your code", exact: true }).click();
    await page.waitForTimeout(300);
  }
  await until(async () => (await editor.evaluate((el) => el.value)).includes("Not implemented: "), `editor must show the starter ${firstLab.entry}`);
  await editor.fill(firstSolution);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await until(async () => (await readFile(join(root, ".workshop/tracks/typescript/playgrounds", first, firstLab.entry), "utf8").catch(() => "Not implemented")).includes("Not implemented") === false, "save must write the playground file");
  await runTests.click();
  await until(async () => !/^FAIL/.test((await status.textContent()) ?? ""), "the second run must replace the earlier output");
  await until(async () => /^(PASS|FAIL)/.test((await status.textContent()) ?? ""), "tests must finish again in the browser");
  assert.match((await status.textContent()) ?? "", /^PASS/, "edited playground must pass in the browser");
  evidence.push("Editing and saving in the browser turns the failing playground into a passing one");
  await page.screenshot({ path: join(root, "acceptance-results/course.png"), fullPage: true });
} finally {
  await browser?.close();
  if (child.exitCode === null) child.kill("SIGTERM");
  await closed;
  await rm(configHome, { recursive: true, force: true });
}
for (const port of [4317, 5173]) await released(port);
evidence.push("Stopping the workshop releases ports 4317 and 5173");
await writeFile(join(root, "acceptance-results/browser.json"), JSON.stringify({ evidence }, null, 2) + "\n");
console.log(evidence.join("\n"));
