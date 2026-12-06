# A tool server you test in-process

## Concept

Step 2.1 answered every request except the one that matters most: `tools/call`, which runs a tool. This step adds it and wraps the whole server in one function, `serve`, that takes one raw message and returns one raw response (or nothing, for a notification).

```text
raw text ──► parseMessage ──► invalid?        ──► error response
                         ├──► notification?   ──► null (no reply)
                         ├──► tools/call      ──► callTool ──► result or error
                         └──► anything else   ──► handleRequest (step 2.1)
```

Because `serve` works on strings, the tests can run a complete MCP session (initialize, initialized, list, call) **in-process**: no child process, no port, no network. A transport only moves these strings between processes, so a server that is correct here stays correct over stdio or HTTP.

Why it matters: an MCP server is shared infrastructure. Several agents depend on it, so its behaviour, including every error, has to be pinned down by fast tests that run on every change.

## Theory

**The request and the result.** The client sends `tools/call` with `params: { name, arguments }`. The [tools section of the MCP specification](https://modelcontextprotocol.io/specification/2025-11-25/server/tools) defines the result as a list of **content** items, here text (`{ type: "text", text }`), with an optional `isError` flag. A tool that returns data sends it as JSON text, which the model can read.

**Two kinds of error, on purpose.** The [tools page of the 2025-11-25 specification](https://modelcontextprotocol.io/specification/2025-11-25/server/tools) separates them: unknown tools and malformed requests are protocol errors, while input validation errors and failures inside the tool are tool execution errors, reported in the result with `isError: true`. The separation decides who sees the problem:

| Kind | Examples | Sent as | Who acts on it |
|---|---|---|---|
| Protocol error | No tool name, unknown tool, `arguments` not an object | A JSON-RPC `error` (`-32602`) | The client program: the request itself was wrong |
| Tool error | Arguments that fail the schema, the tool throws | A normal `result` with `isError: true` | The model: it reads the message and can try again |

This is the same idea as Module 1, where a failing tool became a tool message instead of an exception. A client passes a tool error's text to the model; a protocol error usually means a bug in the client or an out-of-date tool list.

**Validate on the server too.** The server cannot trust that every client checked arguments against `inputSchema`. It checks again before the handler runs (here with the provided `checkArguments`, a small subset of the checks you wrote in step 1.2).

**Notifications get silence.** `serve` returns `null` for a notification such as `notifications/initialized`, so the transport sends nothing back. Replying would break the client's matching of responses to requests.

**In-process tests are the base of the pyramid.** Most of a server's behaviour is message in, message out. Test that with strings, in milliseconds. Keep a few slower tests that start the real process over stdio, for the wiring only. The official [MCP TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk) provides servers, clients and transports, so in production you rarely write this message layer yourself, but you still test your tools through it the same way.

## Check questions

```question
id: tool-error-vs-protocol
prompt: 'A client calls lookup_account with arguments {"customer": 42}. Which response does the server send?'
options:
  - A JSON-RPC error with code -32602
  - 'A result with isError: true and a message saying "customer" must be a string'
  - A result with the account for customer 42
answer: 'A result with isError: true and a message saying "customer" must be a string'
explanation: >-
  The tool exists and the request is well formed; the arguments are what is wrong. Reporting it as a tool error lets
  the model read the message and correct its call.
```

```question
id: unknown-tool-error
prompt: Why is an unknown tool name a protocol error rather than a tool error?
answer: Because no tool ran. The request named something the server does not offer, which points to a client bug or a stale tool list rather than something the model can fix by changing arguments.
explanation: >-
  Tool errors describe a tool's own failure. Asking for a tool that does not exist is a problem with the request,
  which JSON-RPC reports with an error code.
```

```question
id: in-process-why
prompt: What does testing serve with plain strings prove, and what does it not?
options:
  - It proves everything, so no other tests are needed
  - It proves the server's message handling and tools; it does not prove the transport wiring, which needs a few end-to-end tests
  - It proves nothing, because real servers use stdio
answer: It proves the server's message handling and tools; it does not prove the transport wiring, which needs a few end-to-end tests
explanation: >-
  The transport only moves the same strings. Fast in-process tests cover the behaviour; a small number of process-level
  tests cover start-up and framing.
```

```question
id: server-validates
prompt: The client already validates arguments against inputSchema. Why does the server check them again?
answer: Because the server cannot know that every client does, and its tools act on the arguments. Each component checks the input it receives.
explanation: >-
  An MCP server may serve many clients, written by different people. Validating at the server is the only check that
  holds for all of them.
```

## Hands-on

Implement in `index.ts`:

- `callTool(server, id, params)` returns the response to a `tools/call` request, with protocol errors and tool errors as in the table. The starter's comments give each message.
- `serve(server, raw)` parses one raw message and returns the response as JSON text, or `null` for a notification.

`protocol.ts` holds the step 2.1 code, the server definition and `checkArguments`. Read it before you start.

## Recap and next

You have a complete MCP tool server, tested in-process through a whole session. **Next:** the client side, and connecting the server's tools to the agent loop.
