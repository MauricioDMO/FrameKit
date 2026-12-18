---
title: Connect MCP clients
description: Let an AI agent discover templates, check payloads, and preview renders through FrameKit's Model Context Protocol server.
sidebar:
  order: 8
---

Use this guide when an AI agent or MCP-capable editor should work with your
templates directly. The agent can list templates, read their fields and
defaults, validate a payload, and look at a small preview before you produce
the final PNG. For the exact tool contracts, see the
[MCP server reference](/en/users/reference/http-api/mcp).

The MCP server is meant for exploration and iteration. A user keeps the
full-resolution PNG from the [image render API](/en/users/guides/render-images-with-the-api)
or the bundled `fk-render` script, not the MCP preview.

## 1. Confirm the route

Generated projects and Studio mount the server at `/api/mcp`. In an existing
project, add the route yourself:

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

The server is stateless and uses Streamable HTTP. It serves the `2026-07-28`
protocol and falls back to the 2025-era Streamable HTTP protocol for older
clients. It keeps no sessions and has no SSE transport. Like the image API, it
needs the Node.js runtime and an installed Chromium for previews; see
[Render images with the API](/en/users/guides/render-images-with-the-api#2-confirm-the-deployment).

## 2. Prepare a token when auth is enabled

The MCP route follows the same policy as the image render API:

- With `FRAMEKIT_AUTH_ENABLED` missing or `false`, the route needs no credential.
- With `FRAMEKIT_AUTH_ENABLED=true`, every request needs
  `Authorization: Bearer <token>` with a FrameKit API token. Create it under
  Studio **Settings**; the full `fk_` secret is shown only once. See
  [Manage account and tokens](/en/users/guides/manage-account-and-tokens).

Session cookies are not accepted on `/api/mcp`, and FrameKit publishes no OAuth
discovery metadata. Configure the token as a static header in the client.

Keep the token in an environment variable that the MCP client expands. Do not
write the secret into a committed configuration file.

## 3. Configure the client

### Generated client configuration

When you create a project with `create-framekit`, its last prompt lets you
select OpenCode, Codex, and Claude Code, or pass `--mcp` to choose them
non-interactively. The creator writes one project-level file for each selected
client. To add the same configuration to an existing project, create the file
for your client at the project root:

```json title="opencode.json"
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "servers": {
      "framekit": {
        "type": "remote",
        "url": "http://localhost:3000/api/mcp",
        "oauth": false,
        "headers": {
          "Authorization": "Bearer {env:FRAMEKIT_TOKEN}"
        }
      }
    }
  }
}
```

```toml title=".codex/config.toml"
[mcp_servers.framekit]
url = "http://localhost:3000/api/mcp"
bearer_token_env_var = "FRAMEKIT_TOKEN"
```

```json title=".mcp.json"
{
  "mcpServers": {
    "framekit": {
      "type": "http",
      "url": "http://localhost:3000/api/mcp",
      "headers": {
        "Authorization": "Bearer ${FRAMEKIT_TOKEN:-}"
      }
    }
  }
}
```

Each file reads the token from `FRAMEKIT_TOKEN`. In open mode the variable can
stay unset, because the server ignores the header; with
`FRAMEKIT_AUTH_ENABLED=true`, export it with an API token before starting the
client. OpenCode's `oauth: false` stops it from trying an OAuth sign-in that
FrameKit does not offer. Codex loads `.codex/config.toml` only after you trust
the project, and Claude Code asks you to approve a server from `.mcp.json` the
first time. If the project runs on another origin or port, change `url`.

### Other clients

For a client that supports Streamable HTTP, add a server entry that points at
`<origin>/api/mcp`:

```json title="MCP client configuration"
{
  "mcpServers": {
    "framekit": {
      "type": "http",
      "url": "http://localhost:3000/api/mcp",
      "headers": {
        "Authorization": "Bearer ${FRAMEKIT_TOKEN}"
      }
    }
  }
}
```

Omit `headers` when authentication is disabled. The exact file name and
variable expansion syntax depend on the client.

For a client that only supports stdio, bridge the HTTP server with
`mcp-remote`:

```bash
npx -y mcp-remote http://localhost:3000/api/mcp \
  --header "Authorization: Bearer $FRAMEKIT_TOKEN"
```

To inspect the server by hand, run the MCP Inspector and connect it to the same
URL with the Streamable HTTP transport:

```bash
npx @modelcontextprotocol/inspector
```

## 4. Use the tools in order

The server exposes four tools:

| Tool | Purpose |
| --- | --- |
| `list_templates` | Lists slugs, titles, descriptions, tags, sizes, and variants. Accepts optional `query` and `tag` filters. |
| `get_template` | Describes the fields of one variant: kind, whether the field is required, whether the caller must send it, defaults, the effective value, constraints, a JSON Schema, and an example request. |
| `validate_template_data` | Checks a payload without rendering and without downloading images. |
| `preview_template` | Renders the template directly at reduced resolution and returns a JPEG preview of the whole canvas or of a `region`. |

The recommended flow is:

1. Call `list_templates` to find the slug.
2. Call `get_template` for the slug and variant. Fields with `inputRequired: true`
   must be sent; every other field already has a value.
3. Call `validate_template_data` with the `data` you plan to send and fix every
   reported field.
4. Call `preview_template` to check the composition. Change the data and preview
   again as needed. On posters and wide banners, preview a `region` to read small
   text; a preview costs about the same for any canvas size.
5. Produce the final PNG by sending the same `{ template, variant, data }` JSON
   to `POST /api/framekit/images/render`.

`data` contains only the fields you want to change. Omitted fields use the field
default, then the variant content, then any bundled asset.

## 5. Save the final image

From a shell, post the payload to the render API with curl as shown in
[Render images with the API](/en/users/guides/render-images-with-the-api), or
use the `fk-render` script that generated projects include under
`.agents/skills/fk-render/`:

```bash
node .agents/skills/fk-render/scripts/render.mjs og/launch \
  --variant en \
  --data '{"title":"Launch day"}' \
  --image photo=./photo.jpg \
  --out launch-en.png
```

The script reads the origin from `--origin` or `FRAMEKIT_ORIGIN` (default
`http://localhost:3000`) and the token from `FRAMEKIT_TOKEN`. `--data-file path`
loads the data from a JSON file, and `--image field=path` embeds a local raster
image as a data URL. The script prints the absolute path of the saved PNG.

## Security notes

- Treat `/api/mcp` as the same exposure as the image render API. A caller can
  render any template through it and consume render capacity, so the same
  render queue, timeout, image host allowlist, and image input limits apply.
- Before exposing the application to an untrusted network, set
  `FRAMEKIT_AUTH_ENABLED=true`. The MCP route then rejects every request without
  a valid, active, unrevoked API token.
- Keep API tokens server-side or in the local MCP client configuration. Do not
  put them in URLs, browser bundles, templates, logs, or committed files.
- Apply HTTPS and request throttling at the reverse proxy, as described in
  [Security and reverse proxies](/en/users/deployment/security-and-reverse-proxies).
