---
title: MCP package API
description: Mount FrameKit's stateless Model Context Protocol server from a Next.js route.
sidebar:
  order: 9
---

**Import:** `@mauriciodmo/framekit/mcp`  
**Environment:** server-only Node.js.

The MCP entrypoint exports `createFrameKitMcpHandler`, which builds a stateless
Model Context Protocol server for the templates in the generated registry.

## Signature

```ts
function createFrameKitMcpHandler (
  templates: readonly TemplateRegistryEntry[],
  env?: NodeJS.ProcessEnv
): (request: Request) => Promise<Response>
```

- `templates` is the generated registry, usually imported from
  `@framekit/generated/templates`.
- `env` defaults to `process.env` and is read on each request. It supplies
  `FRAMEKIT_AUTH_ENABLED`, the token database settings, and the image-render
  configuration such as `FRAMEKIT_ALLOWED_IMAGE_HOSTS` and
  `FRAMEKIT_RENDER_TIMEOUT_MS`.

The returned function accepts a Web `Request` and returns a `Response`, so it
can be exported directly as App Router route handlers.

## Minimal example

```ts title="src/app/api/mcp/route.ts"
import { createFrameKitMcpHandler } from '@mauriciodmo/framekit/mcp'
import { templates } from '@framekit/generated/templates'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const handler = createFrameKitMcpHandler(templates)

export const GET = handler
export const POST = handler
export const DELETE = handler
```

The handler uses Streamable HTTP, keeps no sessions, and has no SSE transport.
When `FRAMEKIT_AUTH_ENABLED=true`, it requires a FrameKit API token as a Bearer
credential on every request before the MCP server processes it. It registers
the `list_templates`, `get_template`, `validate_template_data`, and
`preview_template` tools.

## Bundle and runtime constraints

This entrypoint is server-only and must not be bundled for browsers or deployed
to an Edge runtime. `preview_template` uses the same Chromium headless shell and
render queue as the image render API, so the handler belongs in the same
long-lived Node.js process.

See the [MCP server reference](/en/users/reference/http-api/mcp),
[Connect MCP clients](/en/users/guides/connect-mcp-clients), and the
[server API](/en/users/reference/package-api/server).
