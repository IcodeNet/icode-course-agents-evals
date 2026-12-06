# A local model (optional)

The graded course never needs a real model. Every step's tests, `npm test` and CI run on scripted fakes, offline and free. A local model is for trying the agent, evals and judge against a real model once you have built them. It runs through [Ollama](https://ollama.com/download), which serves models on your machine at no cost.

## On your own machine (recommended)

From `course/`:

```sh
npm run local-model
```

It does four things, and stops with a clear message at the first that fails:

1. Checks that Ollama is installed (`ollama --version`). When it is not, it prints the official install command for Linux or macOS and exits. It never runs an installer itself: downloading and running a script from the internet is your decision, so read it first if you like (the printed instructions show how).
2. Checks that the Ollama server answers (`GET http://localhost:11434/api/tags`). When it does not, it starts `ollama serve` in the background, with its output in `ollama-serve.log` in your temporary folder.
3. Pulls the model named by `OLLAMA_MODEL`, by default `qwen2.5:1.5b`: about 1 GB on disk, small enough for a laptop CPU, and able to call tools.
4. Prints the two settings the course's real-model adapters read:

```sh
export OLLAMA_BASE_URL=http://localhost:11434/v1
export OLLAMA_MODEL=qwen2.5:1.5b
```

| Exit code | Meaning |
|---|---|
| 0 | Ollama is running and the model is pulled |
| 1 | Something failed: the server did not start, the pull failed, or a setting is not valid; the message says what to do |
| 2 | Ollama is not installed; the message shows the install command |

To use another model, set `OLLAMA_MODEL` before running it, for example `OLLAMA_MODEL=llama3.2:3b npm run local-model`. To use Ollama on another machine, set `OLLAMA_BASE_URL` to its https `/v1` address (plain http works only for this machine); the script then checks that server, never starts one here, and pulls the model onto it with this machine's `ollama` command. On Windows, install Ollama from its download page and set the two variables yourself.

To compare the local model with others on the course's golden set, see [Real models](real-models.md).

Stop the server with `pkill -f "ollama serve"` (or quit the Ollama app on macOS), and free the disk space with `ollama rm qwen2.5:1.5b`.

## In a codespace (possible, slow)

The dev container does not install Ollama, so a codespace starts as quickly as ever and uses no extra storage until you ask for a model. To add one, run `npm run local-model` in `course/`, run the Linux install command it prints, then run `npm run local-model` again.

Know the limits first:

- **No GPU.** A codespace runs the model on its CPU. Replies take seconds to minutes, and longer prompts are slower still. A two-core codespace works with the default model, but slowly; a larger machine type is faster and uses your allowance faster.
- **Storage.** The model download (about 1 GB for the default) counts against your Codespaces storage allowance for as long as the codespace exists. `ollama rm <model>` frees it, and deleting the codespace removes everything.
- **Not kept.** The server stops when the codespace stops. Run `npm run local-model` again after a restart; a model already pulled is not downloaded again.

A codespace uses your own GitHub account's monthly allowance ([how Codespaces use is measured](https://docs.github.com/en/billing/concepts/product-billing/github-codespaces)).

## API keys in a codespace

Hosted providers need an API key. In a codespace, keep keys out of files: add them as Codespaces secrets in your GitHub account under **Settings → Codespaces → Secrets**, and give each secret access to this repository only. A codespace receives them as environment variables when it starts, so restart a running codespace after adding one. Never commit a key or paste one into an issue.
