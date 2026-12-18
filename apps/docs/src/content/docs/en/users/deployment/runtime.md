---
title: Runtime and configuration
description: Configure the Node runtime, Chromium renderer, optional auth database, image hosts, capacity, and render timeout.
sidebar:
  order: 2
---

## Runtime requirements

Generated projects target Node.js `>=22.13.0` and pnpm `>=11.14.0`. The server-side renderer requires the Playwright Chromium browser:

```bash
pnpm framekit browser install
```

On Linux machines where browser system dependencies are not already installed, use:

```bash
pnpm framekit browser install --with-deps
```

Build before starting production:

```bash
pnpm framekit build
pnpm framekit start
```

The browser is a singleton for the process. Each request receives an isolated browser context and page, and the request releases its capacity, page, context, and temporary render job during cleanup. After `FRAMEKIT_BROWSER_IDLE_TIMEOUT_MS` (60 seconds by default) without renders, the browser closes and the server runs a garbage collection so its idle memory returns to the operating system; the next render relaunches the browser automatically. The public server API does not provide a shutdown operation for normal request handling.

## FrameKit variables

These are the application variables in the canonical template. Values are read by the bootstrap, database, development server, or image-render configuration at the points described below.

| Variable | Default | Contract and read point |
| --- | --- | --- |
| `FRAMEKIT_AUTH_ENABLED` | `false` | The only auth switch. Missing or `false` is open mode; exactly `true` enables users, sessions, API tokens, and protected Studio/access routes. Any other value is invalid. |
| `FRAMEKIT_ADMIN_USERNAME` | `admin` | Used only when auth is enabled to bootstrap the first user in an empty database. It must be 3-64 ASCII letters, numbers, `.`, `_`, or `-`. It is not a later user-sync setting. |
| `FRAMEKIT_ADMIN_PASSWORD` | None | Used only when auth is enabled while bootstrapping the first user in an empty database. It must be 12-256 UTF-8 bytes. Keep it in the runtime environment. |
| `FRAMEKIT_DATABASE_PATH` | `.framekit-data/framekit.sqlite` | Auth SQLite path resolved from the process working directory when the database opens. `:memory:` is explicitly non-persistent; open mode does not open SQLite. |
| `PORT` | `3000` | A decimal port from `1` to `65535`. It configures the server port and the renderer's private loopback origin. |
| `FRAMEKIT_ALLOWED_IMAGE_HOSTS` | Empty | Comma-separated exact hostnames for HTTPS remote image inputs. Hostnames are lowercased, limited to 253 characters, and IP literals are rejected. Empty disables remote image fetching. |
| `FRAMEKIT_MAX_CONCURRENT_RENDERS` | `2` | Positive integer from `1` to `32`. It limits active renders in the process. |
| `FRAMEKIT_MAX_QUEUED_RENDERS` | `8` | Integer from `0` to `128`. Renders beyond the concurrency limit wait in a first-in, first-out queue of this size; a full queue returns `503 render_capacity_exhausted`. `0` rejects immediately instead of queueing. Queued time counts toward the render timeout. |
| `FRAMEKIT_BROWSER_IDLE_TIMEOUT_MS` | `60000` | Integer from `1000` to `86400000` milliseconds. The browser closes after this long without renders. Longer values skip relaunches for sporadic traffic at the cost of keeping Chromium's memory. |
| `FRAMEKIT_RENDER_TIMEOUT_MS` | `60000` | Positive integer from `1` to `120000` milliseconds. It aborts or cancels render work after the configured duration. Page and context cleanup is attempted in `finally`; that cleanup wait has no separate documented limit. |

The image handler parses its render configuration when it handles an image request. An invalid port, allowlist, capacity, queue, idle-timeout, or timeout value returns `api_not_configured` rather than silently using an invalid value.

## Memory allocator variables

`framekit start`, `framekit dev`, and the generated Dockerfile set three glibc allocator variables so large render buffers (screenshots, image processing) return to the operating system instead of staying in the process after extreme renders:

| Variable | Value |
| --- | --- |
| `MALLOC_ARENA_MAX` | `2` |
| `MALLOC_MMAP_THRESHOLD_` | `131072` |
| `MALLOC_TRIM_THRESHOLD_` | `131072` |

Values already present in the environment take precedence. glibc reads them only when a process starts, so on Linux with glibc `framekit dev` relaunches itself once with them when any is missing: a small parent process forwards `Ctrl+C` and the exit code to the dev server child. It does not relaunch on macOS, Windows, or musl-based Linux such as Alpine, whose allocators ignore these variables, nor while a debugger is attached (`--inspect`), so breakpoints keep hitting the process that runs the app.

In open mode, image rendering needs no credential but retains all renderer
defenses. Development uploads remain same-origin protected; authentication adds
the active same-origin session requirement. Setting the switch back to `false`
does not delete stored users, sessions, or tokens.

## Development server host variables

`FRAMEKIT_HOST` and `HOST` apply to `framekit dev`, not to the public image-render configuration. The development server chooses `FRAMEKIT_HOST` first, then `HOST`, then `localhost`. `PORT` is shared and defaults to `3000`; invalid values outside `1-65535` stop startup.

The development server also exposes the protected `POST /framekit/assets` upload route for Studio image uploads. That route is a development-server capability and is not part of `/api/framekit/**` production API routing.

## Render lifecycle

The process allows only the configured number of simultaneous renders; further renders wait in the bounded queue. A render uses a temporary job identifier and token in a process-local `Map`; the job has a 120-second TTL and is deleted after the request completes. The job store is lost on restart. The renderer creates a headless Chromium context, blocks unrelated navigation, waits for fonts and images, captures a PNG (in tiles for large canvases), and closes the request context and page. Uploaded and remote image inputs stay in server memory as bytes and are served to Chromium directly, so they never travel through the page as base64.
