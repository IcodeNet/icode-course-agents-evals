# What an MCP server exposes

## Concept

> This module teaches MCP revision 2025-11-25. A newer revision, 2026-07-28, exists; check its [changelog](https://modelcontextprotocol.io/specification/2026-07-28/changelog) before you build against the current protocol.

In Module 1 the tools lived inside the agent's own code. That works for one agent, but Harbour Analytics has several assistants that all need the same account lookup and the same support policies. The **Model Context Protocol (MCP)** is an open protocol for exactly this: a **server** offers tools and data once, and any MCP-capable application can use them.

```text
host application (the triage agent)
  └── MCP client ──── JSON-RPC 2.0 messages ────► MCP server "harbour-support"
                     (over stdio or HTTP)           ├── tools:     lookup_account
                                                    └── resources: harbour://policies/priority
                                                                   harbour://kb/KB-12
```

The [MCP architecture overview for revision 2025-11-25](https://modelcontextprotocol.io/docs/2025-11-25/learn/architecture) names three roles: the **host** is the AI application, it creates one **client** per server connection, and each **server** provides context. A server can offer three kinds of thing:

- **Tools**: functions the model can ask to run, each with a name, a description and an input schema, just like Module 1.
- **Resources**: data the application can read by URI, such as a policy document or a knowledge-base article.
- **Prompts**: reusable prompt templates. The Harbour server does not offer any.

Why it matters: MCP separates *who builds the tool* from *who uses it*. The support team owns the `harbour-support` server; the triage agent, an internal chat assistant and a coding tool can all connect to it without copying its code.

## Theory

**Every message is JSON-RPC 2.0.** MCP messages follow the [JSON-RPC 2.0 specification](https://www.jsonrpc.org/specification). There are three shapes:

| Shape | Has | Example |
|---|---|---|
| Request | `jsonrpc: "2.0"`, `id`, `method`, optional `params` | `{"jsonrpc":"2.0","id":1,"method":"tools/list"}` |
| Response | the same `id`, and either `result` or `error` | `{"jsonrpc":"2.0","id":1,"result":{"tools":[…]}}` |
| Notification | a `method` but **no** `id`; it gets no response | `{"jsonrpc":"2.0","method":"notifications/initialized"}` |

**Errors have standard codes.** JSON-RPC defines `-32700` (parse error), `-32600` (invalid request), `-32601` (method not found) and `-32602` (invalid params). In revision 2025-11-25, the MCP specification uses `-32002` for a resource that does not exist. When a message cannot even be parsed, there is no id to answer, so the response uses `"id": null`. MCP also says a request id must be a string or a number, never `null`. JSON-RPC allows `params` as an array or an object, but MCP always sends an object, so this server rejects an array as an invalid request.

**In 2025-11-25, a session starts with a handshake.** The [lifecycle section of that revision](https://modelcontextprotocol.io/specification/2025-11-25/basic/lifecycle) has the client send `initialize` with the protocol version it wants, its capabilities and its name. The server answers with the version it agrees to, its own capabilities and its name, and the client then sends the `notifications/initialized` notification. Protocol versions are dates, such as `2025-11-25`. If the server does not support the version the client asked for, it answers with one it does support, and the client decides whether it can continue.

**Capabilities say what is on offer.** A server that answers `capabilities: { tools: {}, resources: {} }` is saying "you may call `tools/list`, `tools/call`, `resources/list` and `resources/read`". Clients should not use features the server did not declare.

**Listing is not running.** `tools/list` returns each tool's name, description and `inputSchema`, the same information the model needs. The handler stays on the server. `resources/list` returns each resource's URI, name and type without its content; `resources/read` returns the content of one. That keeps listing cheap even when resources are large.

**Transports carry the messages.** MCP defines a stdio transport (the client starts the server as a child process and they exchange messages over standard input and output) and a Streamable HTTP transport. The message format is the same on both, which is why this step can test the server with plain strings and no transport at all.

## Check questions

```question
id: mcp-roles
prompt: In MCP, which component holds the tool's code and runs it?
options:
  - The host application
  - The MCP client
  - The MCP server
answer: The MCP server
explanation: >-
  The host is the AI application, and its client only sends requests. The server owns the tools and resources, which
  is what lets several hosts share one implementation.
```

```question
id: notification-response
prompt: 'The client sends {"jsonrpc":"2.0","method":"notifications/initialized"}. What does the server send back?'
options:
  - A response with an empty result
  - Nothing, because a message without an id is a notification
  - An Invalid Request error, because the id is missing
answer: Nothing, because a message without an id is a notification
explanation: >-
  In JSON-RPC 2.0 the id is what a response is matched against. A message without one is a notification, and the
  receiver must not reply to it.
```

```question
id: parse-error-id
prompt: 'Why does the response to text that is not valid JSON carry "id": null?'
answer: Because the server could not read the message, so it does not know which request id to answer. JSON-RPC uses null in that case.
explanation: >-
  The id comes from inside the message. If the message cannot be parsed, there is nothing to copy, and null tells the
  client that the error is not tied to one of its requests.
```

```question
id: list-vs-read
prompt: Why does resources/list leave out each resource's content?
answer: Listing should be cheap. The client reads only the resources it needs with resources/read, so a server with large documents does not send them all just to show a list.
explanation: >-
  The same split appears for tools: tools/list shows definitions, and tools/call (next step) runs one.
```

## Hands-on

Implement in `index.ts`:

- `parseMessage(raw)` returns `{ kind: "request", id, method, params }`, `{ kind: "notification", method, params }` or `{ kind: "invalid", response }`, where `response` is the error to send back (parse error or invalid request). `params` defaults to `{}`.
- `handleRequest(server, request)` answers `initialize`, `ping`, `tools/list`, `resources/list` and `resources/read` for `harbourServer`, and returns `Method not found` for anything else.

The helpers `result`, `error` and `isObject` are provided.

## Recap and next

You can read MCP messages and answer the lifecycle, listing and reading requests. **Next:** `tools/call`, the difference between protocol errors and tool errors, and a complete server you test in-process.
