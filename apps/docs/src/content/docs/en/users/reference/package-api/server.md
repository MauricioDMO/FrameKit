---
title: Server package API
description: Mount FrameKit's Node.js optional-access, image, and private render handlers.
sidebar:
  order: 9
---

**Import:** `@mauriciodmo/framekit/server`  
**Environment:** server-only Node.js.

The server entrypoint exports the unified `createFrameKitApiHandler`, access and image handlers, render helpers, private render-page handoff, image-input preparation, render-job helpers, and their public request, error, token, and job types.

## Minimal example

Mount the unified handler from a server-side Next.js catch-all route:

```tsx
import { createFrameKitApiHandler } from '@mauriciodmo/framekit/server'
import { templates } from '@framekit/generated/templates'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const handler = createFrameKitApiHandler(templates)

export const GET = handler
export const POST = handler
export const PATCH = handler
export const DELETE = handler
```

The unified handler serves access operations when `FRAMEKIT_AUTH_ENABLED=true`
and `POST /api/framekit/images/render` in both modes. In open mode, image
requests need no credential and access operations are absent. `createRenderPage`
is the separate private page handoff used by the server-side PNG renderer.

The generated `render-client.tsx` passes the page
`createServerRenderClient(templates, BrowserRenderClient)`. That server component
renders templates declared `renderMode: 'static'` on the server and hands every
other template to the browser client from `createRenderClient`.
`renderTemplateImage` accepts the template's `renderMode`; with `'static'` it
blocks the page's scripts and fails with `render_failed` unless the page was
rendered on the server. See [render mode](/en/users/reference/template#render-mode).

## Bundle and runtime constraints

This entrypoint is server-only and must not be bundled for browsers or deployed to an Edge runtime. Keep any credentials, sessions, API tokens, and render configuration on the server. The renderer requires the explicitly installed Chromium headless shell; it is intended for a long-lived Node.js process.

See [HTTP API](/en/users/reference/http-api), [image render API](/en/users/reference/http-api/image-render), [existing-project integration](/en/users/getting-started/existing-project), and the [development API](/en/users/reference/package-api/dev).
