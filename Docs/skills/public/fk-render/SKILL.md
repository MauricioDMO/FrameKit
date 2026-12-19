---
name: fk-render
description: Render FrameKit templates to PNG files outside Studio, or connect an agent to the FrameKit MCP server. Use when asked to generate, export, save, or batch-render template images from the command line, call the image render API with curl, inspect templates and their fields from an agent, or configure an MCP client for FrameKit.
---

# FrameKit Render

A running FrameKit app (`framekit dev`, or `framekit start` after `framekit build`)
exposes two server-side entry points:

- `POST /api/framekit/images/render` returns the full-resolution PNG. Use it
  for any image a user will keep.
- `/api/mcp` is a Model Context Protocol server for agents. It lists templates,
  describes their fields, validates payloads, and returns small JPEG previews.
  The previews give the agent context and are not final images.

Both entry points follow `FRAMEKIT_AUTH_ENABLED`. When it is missing or `false`, they work
without credentials. When it is `true`, send a FrameKit API token (created under
Studio **Settings**; the `fk_` secret is shown once) as
`Authorization: Bearer <token>`. Keep the token in an environment variable, and do not put it in
source files, URLs, or logs.

## Find the payload

A render request is `{ "template": "<slug>", "variant": "<key>", "data": { ... } }`.
`variant` defaults to the template's `variants.default`. `data` contains only
the fields to override. Omitted fields use the variant `content`, then the
field default; image fields may take either from a template asset file. An
empty string removes an image. Unknown keys and wrong types are
rejected with `invalid_template_data`.

Read the slug, the field keys, and the defaults from `src/templates/<slug>/template.tsx`, or
call the MCP `get_template` tool. Text, color, and image fields are required
unless they declare `required: false`. Number and choice fields always have a
default. Boolean fields default to `false`.

## Save a PNG with the bundled script

The script uses only Node.js 22 built-ins. It posts the request and writes the PNG:

```bash
node .agents/skills/fk-render/scripts/render.mjs og/launch \
  --variant en \
  --data '{"title":"Launch day"}' \
  --image photo=./photo.jpg \
  --out launch-en.png
```

- `--data` takes a JSON object. `--data-file payload.json` loads one from a file,
  and `--data` keys override it.
- `--image field=path` embeds a local PNG, JPEG, WebP, or GIF as a data URL.
- The output defaults to `<slug-with-dashes>[-variant].png`. The script prints the absolute path.
- The origin comes from `--origin`, then `FRAMEKIT_ORIGIN`, and defaults to `http://localhost:3000`.
  The token comes from `FRAMEKIT_TOKEN`.
- On failure it exits with code `1` and prints the HTTP status and the JSON error body.

## Or call the API with curl

```bash
curl --fail-with-body -X POST "${FRAMEKIT_ORIGIN:-http://localhost:3000}/api/framekit/images/render" \
  -H 'Content-Type: application/json' \
  -H "Authorization: Bearer $FRAMEKIT_TOKEN" \
  -d '{"template":"og/launch","variant":"en","data":{"title":"Launch day"}}' \
  -o launch-en.png
```

Drop the `Authorization` header when auth is disabled. Success is `200 image/png`. Errors are JSON
`{ "error", "message", "fields"? }`:

- Fix `invalid_template_data`, `unsupported_image`, and `image_host_not_allowed` in the request.
- Retry `render_capacity_exhausted` (503) after a short wait.
- Fix `api_not_configured` in the environment.

Image fields accept a base64 data URL, a root-relative `/assets/...` or
`/framekit/templates/...` path, or an HTTPS URL. The URL's exact hostname must be listed in
`FRAMEKIT_ALLOWED_IMAGE_HOSTS`.

## Connect an MCP client

Check the project root first: `create-framekit` may have written `opencode.json`
(OpenCode), `.codex/config.toml` (Codex), or `.mcp.json` (Claude Code). They
point at `http://localhost:3000/api/mcp` and read the token from
`FRAMEKIT_TOKEN`, which only an auth-enabled server needs. Codex loads its file
only in a trusted project; Claude Code asks to approve `.mcp.json` servers.

Otherwise, point a Streamable HTTP client at `<origin>/api/mcp`:

```json
{
  "mcpServers": {
    "framekit": {
      "type": "http",
      "url": "http://localhost:3000/api/mcp",
      "headers": { "Authorization": "Bearer ${FRAMEKIT_TOKEN}" }
    }
  }
}
```

Omit `headers` when auth is disabled. Clients that only support stdio can use
`npx -y mcp-remote http://localhost:3000/api/mcp --header "Authorization: Bearer $FRAMEKIT_TOKEN"`.

| Tool | Purpose |
|---|---|
| `list_templates` | Lists slugs, titles, tags, sizes, and variants. Optional `query` and `tag` filters. |
| `get_template` | Describes the fields of one variant: kind, required, `inputRequired`, default, effective value, constraints, options, a JSON Schema, and an example. |
| `validate_template_data` | Checks a payload without rendering or downloading images. |
| `preview_template` | Renders directly at reduced resolution and returns a JPEG. The output has at most `size`×`size` pixels (512 by default, 128 to 1024 allowed), at most 1568 px per side, keeps the aspect ratio, and is never upscaled. An optional `region` `{ x, y, width, height }` in template pixels zooms into part of the canvas. |

Use the tools in this order: `list_templates`, `get_template`, `validate_template_data`, then
`preview_template` to check the composition. Produce the final file with the
script or curl above, using the same JSON.

A preview costs about the same for any canvas size, because Chromium rasterizes it once at
output size. An 8192×8192 poster previews in under a second, while its full PNG takes several
seconds. For posters and wide banners, preview the whole canvas first. Then preview a
`region` to read small text before you export.
