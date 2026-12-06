# An MCP client for the agent

## Concept

The server is ready; now the triage agent has to use it. Inside the host, an **MCP client** holds one connection to one server. It performs the handshake, sends requests with ids, matches the replies, and turns errors into exceptions. A small adapter then turns each tool the server lists into an ordinary tool handler, so the agent loop from Module 1 can use MCP tools without knowing MCP exists.

```text
agent loop ──► handler "lookup_account" ──► client.callTool ──► send(raw) ──► server
    ▲                                                                           │
    └───── text, or an Error the loop turns into a tool message ◄───────────────┘
```

The client takes a single `send` function: give it a string, get back the reply string (or `null`). Over stdio, `send` would write a line to the server process and wait for the matching line. In the tests it calls `serve` directly, an **in-memory transport** that also logs every message, so a test can assert exactly what went over the wire.

Why it matters: this adapter is where two contracts meet, MCP's on one side and your agent's on the other. Getting ids, errors and the handshake right here means every server that speaks the same revision connects the same way.

## Theory

**In revision 2025-11-25, the handshake comes first.** `connect` sends `initialize` with the client's protocol version, capabilities and name. If the server agrees a different version, the client cannot be sure it understands the replies, so it stops with a clear error. Otherwise it sends the `notifications/initialized` notification and the session is ready. Notifications have no id and get no reply, so the client does not wait for one.

**Ids match replies to requests.** Each request gets the next id, starting at 1. Over a real transport several requests can be in flight at once and replies can arrive in any order, so a client keeps a table of pending ids. This client sends one request at a time, but still checks that the reply's id is the one it sent: a mismatch means a broken transport or server, and carrying on would hand one request's result to another.

**Protocol errors become exceptions.** A JSON-RPC `error` reply means the request failed: an unknown tool, a missing method. `request` throws `MCP error <code>: <message>`, which the program sees as an ordinary failure.

**Tool errors become tool messages.** A `tools/call` result with `isError: true` is the tool saying "that did not work". The adapter throws an `Error` with the tool's text. The agent loop from step 1.3 already catches handler errors and sends `{"error": …}` back to the model, so the model sees the message and can retry. Each layer keeps its own job:

| Layer | Turns | Into |
|---|---|---|
| Client | A JSON-RPC error reply | An exception (`MCP error -32602: …`) |
| Adapter | A result with `isError: true` | A rejected handler (`Error(text)`) |
| Agent loop | A rejected handler | A tool message the model reads |

**Text is what the model reads.** A result's `content` can hold several items of several types. The adapter keeps the text items and joins them with newlines; a richer host could pass images to a model that accepts them.

**Untrusted on the way back too.** Tool results come from another program, and a server can be written by someone else. Treat what it returns like any other untrusted input: it goes to the model as data, never as instructions to your code.

## Check questions

```question
id: client-checks-version
prompt: The server answers initialize with a protocol version the client does not support. What should the client do?
options:
  - Continue, since most messages look the same
  - Stop with a clear error, because it cannot be sure it understands the server's replies
  - Retry initialize until the server agrees
answer: Stop with a clear error, because it cannot be sure it understands the server's replies
explanation: >-
  The version is the contract for every message that follows. A client that carries on with a version it does not
  know risks misreading results silently.
```

```question
id: id-mismatch
prompt: Why check that a reply's id matches the request's id, even when only one request is in flight?
answer: A mismatch means the transport or server is broken. Accepting the reply would hand one request's result to another, a silent and dangerous bug.
explanation: >-
  Ids are how JSON-RPC pairs requests and responses. Checking them costs one comparison and turns a confusing failure
  into an immediate, clear error.
```

```question
id: is-error-path
prompt: lookup_account returns a result with isError true and the text "no such customer". What does the model see?
options:
  - Nothing; the run ends with an exception
  - A tool message with the error text, because the adapter rejects and the agent loop turns that into a tool result
  - The raw JSON-RPC response
answer: A tool message with the error text, because the adapter rejects and the agent loop turns that into a tool result
explanation: >-
  Each layer converts the failure into the form the next layer expects, and the model ends up with a readable message
  it can act on.
```

## Hands-on

Implement in `index.ts`:

- `createClient(send)` returns a client with `request`, `connect`, `listTools` and `callTool`. The starter's comments give the exact messages and errors.
- `toAgentTools(client, tools)` returns one handler per tool, keyed by name, that resolves with the tool's text or rejects with it when `isError` is true.

`server.ts` and `protocol.ts` hold the server from steps 2.1 and 2.2; the tests connect to it through an in-memory transport.

## Recap and next

The agent can now use any MCP server's tools through one small adapter. **Next:** the Module 2 recap, then Module 3 starts measuring the agent.
