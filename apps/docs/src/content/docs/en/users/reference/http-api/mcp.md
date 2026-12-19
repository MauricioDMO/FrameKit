---
title: MCP server
description: Reference the FrameKit Model Context Protocol endpoint, its authentication, and the inputs and outputs of its tools.
sidebar:
  order: 10
---

## Endpoint

```text
GET | POST | DELETE /api/mcp
```

The route is mounted from `src/app/api/mcp/route.ts` with
[`createFrameKitMcpHandler`](/en/users/reference/package-api/mcp) and must stay
on the Node.js runtime. It is a stateless Model Context Protocol server over
Streamable HTTP. It serves the `2026-07-28` protocol and falls back to the
2025-era Streamable HTTP protocol. It issues no session identifiers and has no
SSE transport. The MCP handler answers protocol-level problems, such as an
unsupported method or malformed JSON-RPC, with its own responses.

The server identifies itself as `framekit` with the installed package version
and sends instructions that describe the recommended tool order. For a
step-by-step setup, see [Connect MCP clients](/en/users/guides/connect-mcp-clients).

## Authentication

The route follows the same policy as the [image render API](/en/users/reference/http-api/image-render),
but accepts only Bearer tokens:

| `FRAMEKIT_AUTH_ENABLED` | Requirement |
| --- | --- |
| Missing or `false` | No credential. |
| `true` | Every request needs `Authorization: Bearer <token>` with a valid, active, unrevoked FrameKit API token. |
| Any other value | Every request fails with `503 api_not_configured`. |

The `framekit_session` cookie is not accepted on this route. FrameKit publishes
no OAuth discovery or protected-resource metadata; configure the token as a
static header in the MCP client.

Authentication runs before the MCP handler sees the request. The rejection
responses use the same JSON shape and headers as the image API:

| Status | Body | Notes |
| ---: | --- | --- |
| `401` | `{"error":"unauthorized","message":"Unauthorized"}` | Missing, malformed, or invalid Bearer token. Includes `WWW-Authenticate: Bearer`. |
| `503` | `{"error":"api_not_configured",...}` | `FRAMEKIT_AUTH_ENABLED` is not a valid value. |

Both responses use `Content-Type: application/json` and `Cache-Control: no-store`.

## Tool results and errors

A successful tool call returns a JSON document in a `text` content block.
`preview_template` also returns an `image` content block.

A failed tool call returns an MCP result with `isError: true` and a `text`
content block containing `{ "error", "message", "fields"? }`. The codes are the
[image API error codes](/en/users/reference/http-api/errors), for example
`template_not_found`, `invalid_template_data`,
`render_capacity_exhausted`, `render_timeout`, and `api_not_configured`.
Tools that accept `variant` return `invalid_variant` for a variant the template does not
declare. `fields` is present only for
`invalid_template_data`.

## `list_templates`

Lists the templates in the generated registry. Read-only.

| Input | Type | Meaning |
| --- | --- | --- |
| `query` | string, optional | Case-insensitive text matched against slug, title, description, and tags. |
| `tag` | string, optional | Returns only templates that have this tag, case-insensitive. |

Result:

```json
{
  "count": 1,
  "templates": [
    {
      "slug": "og/launch",
      "title": "Launch card",
      "description": "Open Graph card for launches",
      "tags": ["og"],
      "width": 1200,
      "height": 630,
      "defaultVariant": "en",
      "variants": [
        { "key": "en", "label": "English", "isDefault": true },
        { "key": "es", "label": "Español", "isDefault": false }
      ]
    }
  ]
}
```

## `get_template`

Describes the fields of one template variant. Read-only.

| Input | Type | Meaning |
| --- | --- | --- |
| `template` | string | Template slug. |
| `variant` | string, optional | Variant key. Defaults to the template's default variant. |

The result contains the `list_templates` summary plus `marketingDescription`
when declared, the selected `variant`, `fields`, `dataSchema`, and `example`.
Each entry in `fields` has:

| Key | Meaning |
| --- | --- |
| `key`, `kind`, `label`, `placeholder` | The field key, its kind (`text`, `color`, `number`, `choice`, `boolean`, or `image`), and its labels. |
| `required` | Whether the resolved value must be non-empty. Text, color, and image fields are required unless they declare `required: false`. Number and choice fields always have a default, and boolean fields default to `false`, so they are never required. |
| `inputRequired` | Whether the caller must send the field: it is required and still empty after the variant content, the field default, and any template asset file. |
| `hasDefault`, `defaultValue` | Whether the field declares a default and its value. An image default that points at a template file, such as `./assets/logo.svg`, is returned as its public URL. |
| `value` | The effective value used for this variant when the field is omitted. |
| `minLength`, `maxLength` | Text length limits. |
| `min`, `max`, `step` | Number limits. `step` defaults to `1`. |
| `options` | Choice options as `{ value, label }`. |
| `source` | For image fields, where `value` comes from when the field is omitted: `content`, `variant-asset`, `default`, `default-asset`, or `none`. |
| `scope` | Deprecated image field scope, `common` or `variant`. Present only when the template declares it. |

`dataSchema` is a JSON Schema object for `data` with
`additionalProperties: false`; its `required` list contains the fields with
`inputRequired: true`. `example` is a ready-to-use request
`{ template, variant, data }` that fills only the fields the caller must send.

An unknown slug returns `template_not_found`; an unknown variant returns
`invalid_variant`.

## `validate_template_data`

Checks a payload as the render pipeline would, without rendering and without
downloading remote images. Read-only.

| Input | Type | Meaning |
| --- | --- | --- |
| `template` | string | Template slug. |
| `variant` | string, optional | Variant key. Defaults to the template's default variant. |
| `data` | object, optional | Field values keyed by field key. Values are strings, numbers, or booleans. |

A valid payload returns the fully resolved data and, in `imageSources`, where
each image field's value comes from: `edit` (the request `data`), `content`,
`variant-asset`, `default`, `default-asset`, or `none`. Data URLs are
abbreviated so the result does not echo image bytes:

```json
{
  "valid": true,
  "variant": "en",
  "data": {
    "title": "Launch day",
    "photo": "data:image/png;base64,… (18320 base64 characters)",
    "logo": "/framekit/templates/social-card/logo.svg"
  },
  "imageSources": {
    "photo": "edit",
    "logo": "default-asset"
  }
}
```

An empty string `""` for an image field explicitly removes the image; a
required image field then fails validation.

An invalid payload returns a code per field:

```json
{
  "valid": false,
  "variant": "en",
  "fields": {
    "subtitle": { "code": "unknown_field" },
    "count": { "code": "invalid_type", "expected": "number" },
    "title": { "code": "text_too_long", "maxLength": 60 }
  }
}
```

| Code | Meaning |
| --- | --- |
| `unknown_field` | The key is not a declared field. |
| `invalid_type` | The value has the wrong JSON type. `expected` is `string`, `number`, or `boolean`. |
| `unsupported_image` | The image source is not a supported data URL, root-relative path, or HTTPS URL. |
| `image_host_not_allowed` | The image URL's hostname is not in `FRAMEKIT_ALLOWED_IMAGE_HOSTS`, or the URL is not allowed by the host policy. |
| `request_too_large` | An embedded image exceeds the size limit. |
| `required`, `text_too_short`, `text_too_long`, `invalid_number`, `number_too_small`, `number_too_large`, `invalid_step`, `invalid_color`, `invalid_choice`, `invalid_boolean` | The standard template data validation codes, with their `minLength`, `maxLength`, `min`, `max`, or `step` details. |

A remote image that passes this check can still fail during rendering, for
example with `image_fetch_failed`.

## `preview_template`

Renders the template through the same pipeline as the image render API,
including the render queue, `FRAMEKIT_RENDER_TIMEOUT_MS`, the image host
allowlist, and the image input limits. It reaches the network only to fetch
allowed remote images.

| Input | Type | Meaning |
| --- | --- | --- |
| `template` | string | Template slug. |
| `variant` | string, optional | Variant key. Defaults to the template's default variant. |
| `data` | object, optional | Field values, as for `validate_template_data`. |
| `size` | integer, optional | Pixel budget as the side of an equivalent square, from `128` to `1024`. The preview has at most `size`×`size` pixels. Defaults to `512`. |
| `region` | object, optional | `{ x, y, width, height }` in template pixels. Previews only this area, which must lie inside the canvas, otherwise the result is `invalid_region`. |

The preview keeps the aspect ratio. It has at most `size`×`size` pixels and at
most 1568 px per side, and it is never enlarged beyond the template's own size.
A pixel budget keeps wide banners legible: at the default budget a 3000×250
banner previews at 1568×131, an 8192×8192 poster at 512×512, and a 1200×630
card at 707×371.

Chromium rasterizes the capture once at output size, so preview cost does not
grow with the canvas. It uses the same layout viewport as the full render, so
the composition matches the export. In a measurement on the development server,
an 8192×8192 poster took 0.9 s to preview and 6.3 s to export as a full PNG.

The result has two content blocks:

1. An `image` block with a `image/jpeg` preview at quality 70.
2. A `text` block with JSON. `region` appears only when you requested one, and
   `timings` holds the render phase durations in milliseconds:

```json
{
  "template": "og/launch",
  "variant": "en",
  "renderedSize": { "width": 1200, "height": 630 },
  "preview": { "mimeType": "image/jpeg", "width": 707, "height": 371, "scale": 0.5893, "bytes": 22444 },
  "timings": { "queue": 0, "browser": 46, "load": 535, "ready": 182, "settle": 134, "capture": 38 },
  "fullImage": "POST the same template, variant, and data as JSON to /api/framekit/images/render to get the 1200x630 PNG."
}
```

The preview is context for the agent, not a deliverable. The full-resolution
PNG comes from `POST /api/framekit/images/render` with the same
`{ template, variant, data }` JSON.

## Security

Treat `/api/mcp` as the same exposure as the image render API: any caller that
passes authentication can render templates and consume render capacity. Read
[Security and reverse proxies](/en/users/deployment/security-and-reverse-proxies)
before exposing it publicly.
