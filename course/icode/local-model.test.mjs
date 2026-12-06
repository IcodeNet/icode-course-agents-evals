// `npm run local-model`, run offline in `npm run test:tools`: every command and HTTP call is a fake, so no test
// reaches the network or needs Ollama.
import { EventEmitter } from "node:events";
import { describe, expect, test, vi } from "vitest";
import { DEFAULT_BASE_URL, DEFAULT_MODEL, EXIT, hasModel, installHelp, main, settings } from "./local-model.mjs";

/** A fetch that answers /api/tags from a queue of model lists; null in the queue means "no server". */
function fakeFetch(answers) {
  const calls = [];
  const impl = async (url) => {
    calls.push(url);
    const next = answers.length > 1 ? answers.shift() : answers[0];
    if (next === null) throw new Error("ECONNREFUSED");
    return { ok: true, json: async () => ({ models: next.map((name) => ({ name })) }) };
  };
  return { impl, calls };
}

/** A spawn that records each command and exits with `code`. */
function fakeLaunch(code = 0, pid) {
  const calls = [];
  const options = [];
  const impl = (cmd, args, opts) => {
    calls.push([cmd, ...args]);
    options.push(opts);
    const child = new EventEmitter();
    child.pid = pid;
    child.unref = () => {};
    setImmediate(() => child.emit("close", code));
    return child;
  };
  return { impl, calls, options };
}

const installed = () => ({ status: 0, stdout: "ollama version is 0.0.0-test\n" });
const missing = () => ({ status: null, error: Object.assign(new Error("spawnSync ollama ENOENT"), { code: "ENOENT" }) });

function harness({ env = {}, platform = "linux", tags, run = installed, pullCode = 0, pid } = {}) {
  const out = [];
  const err = [];
  const fetch = fakeFetch(tags);
  const launch = fakeLaunch(pullCode, pid);
  const go = () =>
    main({ env, platform, log: (l) => out.push(l), error: (l) => err.push(l), run, launch: launch.impl, fetchImpl: fetch.impl, wait: async () => {}, startAttempts: 3 });
  return { go, out, err, fetch, launch };
}

describe("settings", () => {
  test("defaults to the local OpenAI-compatible endpoint and the small default model", () => {
    expect(settings({})).toEqual({ baseUrl: DEFAULT_BASE_URL, apiRoot: "http://localhost:11434", model: DEFAULT_MODEL, local: true });
  });

  test("reads OLLAMA_BASE_URL and OLLAMA_MODEL, and refuses values that are not a URL or a model name", () => {
    expect(settings({ OLLAMA_BASE_URL: "https://gpu-box.example:11434/v1/", OLLAMA_MODEL: "llama3.2:1b" })).toMatchObject({ apiRoot: "https://gpu-box.example:11434", model: "llama3.2:1b", local: false });
    expect(settings({ OLLAMA_BASE_URL: "not a url" }).error).toMatch(/not a URL/);
    expect(settings({ OLLAMA_BASE_URL: "file:///etc" }).error).toBe("OLLAMA_BASE_URL must start with http:// or https://, not file:");
    expect(settings({ OLLAMA_BASE_URL: "ftp://files.example/v1" }).error).toBe("OLLAMA_BASE_URL must start with http:// or https://, not ftp:");
    expect(settings({ OLLAMA_MODEL: "x; rm -rf ~" }).error).toMatch(/not a model name/);
  });

  test("a remote host needs https, as the course's adapters do; plain http is for this machine only", () => {
    expect(settings({ OLLAMA_BASE_URL: "http://gpu-box.example:11434/v1" }).error).toMatch(/https for a remote host/);
    expect(settings({ OLLAMA_BASE_URL: "http://127.0.0.1:11434/v1" }).error).toBeUndefined();
  });

  test("a URL with a user name or password is refused, and the password is never printed", () => {
    const r = settings({ OLLAMA_BASE_URL: "https://u:s3cret@gpu-box.example/v1" });
    expect(r.error).toMatch(/user name or password/);
    expect(r.error).not.toContain("s3cret");
  });

  test("a model without a tag matches its :latest name", () => {
    expect(hasModel(["llama3.2:latest"], "llama3.2")).toBe(true);
    expect(hasModel(["qwen2.5:1.5b"], "qwen2.5:3b")).toBe(false);
  });
});

describe("install help", () => {
  test("prints the official commands and never runs them", () => {
    expect(installHelp("linux")).toContain("curl -fsSL https://ollama.com/install.sh | sh");
    expect(installHelp("linux")).toContain("-o ollama-install.sh");
    expect(installHelp("darwin")).toContain("brew install ollama");
    expect(installHelp("win32")).toContain("https://ollama.com/download");
  });
});

describe("main", () => {
  test("Ollama missing: prints the install command, runs nothing, exits 2", async () => {
    const h = harness({ tags: [null], run: missing });
    expect(await h.go()).toBe(EXIT.notInstalled);
    expect(h.err.join("\n")).toContain("https://ollama.com/install.sh");
    expect(h.launch.calls).toEqual([]);
  });

  test("installed but stopped: starts `ollama serve`, waits for it, pulls the default model, prints the settings", async () => {
    const h = harness({ tags: [null, null, []] });
    expect(await h.go()).toBe(EXIT.ready);
    expect(h.launch.calls).toEqual([["ollama", "serve"], ["ollama", "pull", DEFAULT_MODEL]]);
    expect(h.launch.options[0].env.OLLAMA_HOST).toBe("localhost:11434");
    expect(h.out.join("\n")).toContain(`export OLLAMA_BASE_URL=${DEFAULT_BASE_URL}`);
    expect(h.out.join("\n")).toContain(`export OLLAMA_MODEL=${DEFAULT_MODEL}`);
    expect(h.fetch.calls.every((u) => u === "http://localhost:11434/api/tags")).toBe(true);
  });

  test("`ollama serve` listens on this machine only, even when the shell sets OLLAMA_HOST to every interface", async () => {
    const before = process.env.OLLAMA_HOST;
    process.env.OLLAMA_HOST = "0.0.0.0:9999";
    try {
      const h = harness({ tags: [null, []] });
      expect(await h.go()).toBe(EXIT.ready);
      expect(h.launch.options[0].env.OLLAMA_HOST).toBe("localhost:11434");
    } finally {
      if (before === undefined) delete process.env.OLLAMA_HOST;
      else process.env.OLLAMA_HOST = before;
    }
  });

  test("a server that never answers after starting: stops it, exits 1 and says how to start it by hand", async () => {
    const kill = vi.spyOn(process, "kill").mockImplementation(() => true);
    const h = harness({ tags: [null], pid: 424242 });
    try {
      expect(await h.go()).toBe(EXIT.failed);
      expect(kill).toHaveBeenCalledWith(424242);
    } finally {
      kill.mockRestore();
    }
    expect(h.err.join("\n")).toMatch(/ollama serve/);
    expect(h.launch.calls).toEqual([["ollama", "serve"]]);
  });

  test("running with the model already pulled: no commands, exits 0", async () => {
    const h = harness({ tags: [[DEFAULT_MODEL]] });
    expect(await h.go()).toBe(EXIT.ready);
    expect(h.launch.calls).toEqual([]);
    expect(h.out.join("\n")).toContain("already pulled");
  });

  test("OLLAMA_MODEL picks the model; a failed pull exits 1", async () => {
    const h = harness({ env: { OLLAMA_MODEL: "llama3.2:1b" }, tags: [[]], pullCode: 1 });
    expect(await h.go()).toBe(EXIT.failed);
    expect(h.launch.calls).toEqual([["ollama", "pull", "llama3.2:1b"]]);
    expect(h.err.join("\n")).toMatch(/ollama pull llama3\.2:1b.*failed/);
    expect(h.launch.options[0].env.OLLAMA_HOST).toBe("http://localhost:11434");
  });

  test("a remote OLLAMA_BASE_URL that does not answer: no local server is started, exits 1", async () => {
    const h = harness({ env: { OLLAMA_BASE_URL: "https://gpu-box.example:11434/v1" }, tags: [null] });
    expect(await h.go()).toBe(EXIT.failed);
    expect(h.launch.calls).toEqual([]);
    expect(h.err.join("\n")).toContain("https://gpu-box.example:11434");
  });

  test("a bad setting exits 1 before any check", async () => {
    const h = harness({ env: { OLLAMA_MODEL: "$(whoami)" }, tags: [[]] });
    expect(await h.go()).toBe(EXIT.failed);
    expect(h.fetch.calls).toEqual([]);
  });

  test("in a codespace it states the CPU-only and storage limits", async () => {
    const h = harness({ env: { CODESPACES: "true" }, tags: [[DEFAULT_MODEL]] });
    expect(await h.go()).toBe(EXIT.ready);
    expect(h.out.join("\n")).toMatch(/no GPU/);
    expect(h.out.join("\n")).toMatch(/storage allowance/);
  });
});
