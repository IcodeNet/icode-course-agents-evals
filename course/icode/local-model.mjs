#!/usr/bin/env node
// `npm run local-model`: an optional local model through Ollama, on your own Linux or macOS machine or in a codespace.
// The graded course never needs it: every step's tests run on scripted fakes.
//
// It checks that Ollama is installed (`ollama --version`) and that its server answers (GET /api/tags). When Ollama is
// missing it prints the official install command and stops: downloading and running an installer is the learner's
// decision, so this script never pipes a remote script to a shell. When the server is not running it starts
// `ollama serve` in the background. Then it pulls one small model (OLLAMA_MODEL, default below) and prints the
// environment variables that point the course's adapters at it.
//
// Exit codes: 0 ready, 1 failed (server did not start, pull failed, bad setting), 2 Ollama is not installed.
import { spawn, spawnSync } from "node:child_process";
import { DEFAULT_MODELS } from "../providers/index.mjs";
import { openSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/** The default local model, the same one the course's adapters use: about 1 GB on disk, runs on a CPU, and supports tool calling in Ollama. */
export const DEFAULT_MODEL = DEFAULT_MODELS.ollama;
export const DEFAULT_MODEL_SIZE = "about 1 GB";
export const DEFAULT_BASE_URL = "http://localhost:11434/v1";
export const EXIT = Object.freeze({ ready: 0, failed: 1, notInstalled: 2 });

/** The settings from the environment: the OpenAI-compatible base URL, Ollama's own API root, and the model. */
export function settings(env = process.env) {
  const baseUrl = (env.OLLAMA_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, "");
  const model = env.OLLAMA_MODEL || DEFAULT_MODEL;
  let url;
  try {
    url = new URL(baseUrl);
  } catch {
    return { error: "OLLAMA_BASE_URL is not a URL" };
  }
  if (url.username || url.password) return { error: "OLLAMA_BASE_URL must not contain a user name or password" };
  if (url.protocol !== "http:" && url.protocol !== "https:") return { error: `OLLAMA_BASE_URL must start with http:// or https://, not ${url.protocol}` };
  // Model names look like "qwen2.5:1.5b" or "library/llama3.2:1b"; anything else is refused before it reaches a command.
  if (!/^[A-Za-z0-9][A-Za-z0-9._\-/]*(:[A-Za-z0-9._\-]+)?$/.test(model)) return { error: `OLLAMA_MODEL is not a model name: ${model}` };
  const apiRoot = baseUrl.replace(/\/v1$/, "");
  const local = ["localhost", "127.0.0.1", "[::1]", "::1"].includes(url.hostname);
  // The course's adapters accept plain http only for this machine, so a remote server needs https here too.
  if (url.protocol === "http:" && !local) return { error: "OLLAMA_BASE_URL must use https for a remote host (http only for localhost)" };
  return { baseUrl, apiRoot, model, local };
}

/** The install instructions for this platform. Printed only: the learner reads them and decides. */
export function installHelp(platform = process.platform) {
  if (platform === "linux")
    return [
      "Ollama is not installed. The official install command for Linux is:",
      "",
      "  curl -fsSL https://ollama.com/install.sh | sh",
      "",
      "It downloads and runs a script from ollama.com with sudo. To read it first:",
      "",
      "  curl -fsSL https://ollama.com/install.sh -o ollama-install.sh",
      "  less ollama-install.sh",
      "  sh ollama-install.sh",
      "",
      "Then run `npm run local-model` again.",
    ].join("\n");
  if (platform === "darwin")
    return [
      "Ollama is not installed. On macOS, install it with Homebrew:",
      "",
      "  brew install ollama",
      "",
      "or download the app from https://ollama.com/download and open it once.",
      "Then run `npm run local-model` again.",
    ].join("\n");
  return [
    `Ollama is not installed. This script supports Linux and macOS; on ${platform}, download Ollama from https://ollama.com/download,`,
    "start it, then set OLLAMA_BASE_URL and OLLAMA_MODEL as docs/local-model.md describes.",
  ].join("\n");
}

/** The lines that point the course's adapters at the model. */
export function envLines({ baseUrl, model }) {
  return [`export OLLAMA_BASE_URL=${baseUrl}`, `export OLLAMA_MODEL=${model}`];
}

/** A note for codespaces, which have no GPU. */
export const CODESPACE_NOTE =
  "In a codespace the model runs on the CPU (there is no GPU): expect replies to take seconds to minutes. The model download counts against your Codespaces storage allowance; `ollama rm <model>` frees it.";

// ---------------------------------------------------------------- side effects, injectable for tests

/** `ollama --version`: the version text, or null when the command is missing or fails. */
export function ollamaVersion(run = spawnSync) {
  const r = run("ollama", ["--version"], { encoding: "utf8" });
  if (r.error || r.status !== 0) return null;
  return String(r.stdout || r.stderr || "").trim() || "unknown version";
}

/** GET <apiRoot>/api/tags: the names of the pulled models, or null when the server does not answer. */
export async function listModels(apiRoot, fetchImpl = fetch, timeoutMs = 3000) {
  try {
    const r = await fetchImpl(`${apiRoot}/api/tags`, { signal: AbortSignal.timeout(timeoutMs) });
    if (!r.ok) return null;
    const body = await r.json();
    return Array.isArray(body?.models) ? body.models.map((m) => String(m?.name ?? m?.model ?? "")) : [];
  } catch {
    return null;
  }
}

/**
 * Starts `ollama serve` detached, listening on `apiRoot`'s host only (never an inherited OLLAMA_HOST such as
 * 0.0.0.0), with its output in a log file. Returns the log path and the child.
 */
export function startServer(apiRoot, launch = spawn) {
  const log = join(tmpdir(), "ollama-serve.log");
  const out = openSync(log, "a");
  const child = launch("ollama", ["serve"], {
    detached: true,
    stdio: ["ignore", out, out],
    env: { ...process.env, OLLAMA_HOST: new URL(apiRoot).host },
  });
  child.on?.("error", () => {});
  child.unref?.();
  return { log, child };
}

/** `ollama pull <model>` against the server at `apiRoot` (OLLAMA_HOST), with its progress shown. Resolves to the exit code. */
export function pullModel(model, apiRoot, launch = spawn) {
  return new Promise((resolve) => {
    const child = launch("ollama", ["pull", model], { stdio: "inherit", env: { ...process.env, OLLAMA_HOST: apiRoot } });
    child.on("error", () => resolve(1));
    child.on("close", (code) => resolve(code ?? 1));
  });
}

/** Is `model` among `names`? A name without a tag means ":latest". */
export function hasModel(names, model) {
  const full = model.includes(":") ? model : `${model}:latest`;
  return names.some((n) => n === model || n === full);
}

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * The whole check. Every side effect comes from `deps`, so the tests run it offline. Returns an exit code from EXIT.
 */
export async function main({
  env = process.env,
  platform = process.platform,
  log = console.log,
  error = console.error,
  run = spawnSync,
  launch = spawn,
  fetchImpl = fetch,
  wait = pause,
  startAttempts = 20,
  startIntervalMs = 500,
} = {}) {
  const s = settings(env);
  if (s.error) {
    error(s.error);
    return EXIT.failed;
  }
  if (env.CODESPACES === "true") log(CODESPACE_NOTE + "\n");

  let models = await listModels(s.apiRoot, fetchImpl);
  if (models === null) {
    if (!s.local) {
      error(`No Ollama server answers at ${s.apiRoot} (from OLLAMA_BASE_URL). Start it on that host, or unset OLLAMA_BASE_URL to use this machine.`);
      return EXIT.failed;
    }
    const version = ollamaVersion(run);
    if (!version) {
      error(installHelp(platform));
      return EXIT.notInstalled;
    }
    log(`Ollama is installed (${version}) but its server is not running. Starting \`ollama serve\` in the background…`);
    let logPath;
    let child;
    try {
      ({ log: logPath, child } = startServer(s.apiRoot, launch));
    } catch (e) {
      error(`Could not start \`ollama serve\` (${e.message}). Start it yourself in another terminal with \`ollama serve\`, then run this again.`);
      return EXIT.failed;
    }
    for (let i = 0; i < startAttempts && models === null; i++) {
      await wait(startIntervalMs);
      models = await listModels(s.apiRoot, fetchImpl);
    }
    if (models === null) {
      // Stop the server this run started, so "start it yourself" does not hit "address in use".
      try {
        if (child?.pid) process.kill(child.pid);
      } catch {}
      error(`\`ollama serve\` did not answer at ${s.apiRoot}. Its output is in ${logPath}. Start it yourself in another terminal with \`ollama serve\`, then run this again.`);
      return EXIT.failed;
    }
    log(`The Ollama server is running (output in ${logPath}; stop it with \`pkill -f "ollama serve"\`).`);
  } else {
    log(`An Ollama server answers at ${s.apiRoot}.`);
  }

  if (hasModel(models, s.model)) {
    log(`${s.model} is already pulled.`);
  } else {
    const size = s.model === DEFAULT_MODEL ? ` (${DEFAULT_MODEL_SIZE})` : "";
    log(`Pulling ${s.model}${size}…`);
    const code = await pullModel(s.model, s.apiRoot, launch);
    if (code !== 0) {
      error(`\`ollama pull ${s.model}\` failed (exit ${code}). Check that the \`ollama\` command is installed here, the model name at https://ollama.com/library, your network and the free disk space.`);
      return EXIT.failed;
    }
  }

  log(["", "Ready. Point the course's adapters at the model with:", "", ...envLines(s).map((l) => "  " + l), "", "Set them in the shell where you run `npm run compare` or use the course's adapters."].join("\n"));
  return EXIT.ready;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().then((code) => process.exit(code));
}
