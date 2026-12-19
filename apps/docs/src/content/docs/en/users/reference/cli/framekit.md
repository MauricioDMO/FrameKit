---
title: framekit CLI
description: Run generation, validation, development, production, and browser-install commands for a FrameKit project.
sidebar:
  order: 12
---

Run `framekit` from the consumer project root. Every command uses `process.cwd()` as its project root. The executable accepts these commands:

```text
framekit generate
framekit check
framekit dev
framekit build
framekit start
framekit migrate-assets
framekit browser install [--with-deps]
```

Standard commands reject extra arguments. The browser command accepts only the optional `--with-deps` flag. The CLI has no `--help` or `--version` command.

## `framekit generate`

Scans `src/templates` and writes the project-local generated modules under `src/generated/framekit/`:

- `templates.ts`
- `brands.ts`
- `studio-client.tsx`
- `render-client.tsx`
- `browser-render-client.tsx`

It also synchronizes discovered template assets under `public/framekit/templates/`. The command requires at least one discovered template.

```bash
pnpm framekit generate
```

## `framekit check`

Runs `generate` first, then validates every discovered template definition and every declared content variant. It uses a temporary checker under `.framekit/`, removes that temporary directory after the check, and reports structured validation errors. Templates with `renderMode: 'static'` are also rendered on the server for every variant, without a browser; an error thrown while rendering is reported as `static render failed`. It is not a TypeScript typecheck and does not render PNG output.

It also checks image assets. A `./` image reference that does not start with `./assets/` or names a missing file is an error. Warnings, prefixed with `advertencia:`, report the deprecated `assets/common/` and `assets/<variant>/` layout, deprecated `scope` on image fields, files that match no image field (with a suggested key), files for a non-image field or an unknown variant, variant files ignored by `scope: 'common'`, unreferenced files outside the `<key>.<ext>` or `<key>.<variant>.<ext>` convention, and code values that override a file. Warnings do not fail the check. Messages are printed in Spanish and prefixed with the template path.

```bash
pnpm framekit check
```

## `framekit dev`

Runs `generate` before starting the Next.js development server with Turbopack. It watches paths under `src/templates` and `src/brand` and regenerates the generated modules when they change. It does not require a production build.

```bash
pnpm framekit dev
```

The development server uses `FRAMEKIT_HOST`, then `HOST`, then `localhost` for its hostname, and `PORT` with a default of `3000`.

## `framekit build`

Runs `check` first. When validation succeeds, it runs `next build` and prepares the standalone output under `.framekit/next/`, including the public and Next static assets needed by that server. A separate build is not required before this command.

```bash
pnpm framekit build
```

## `framekit start`

Starts the existing production standalone server. It does not run `generate`, `check`, or `next build`; run `framekit build` successfully first.

```bash
pnpm framekit start
```

The launched standalone server inherits its environment. Next.js reads production `HOSTNAME` and `PORT`; `FRAMEKIT_HOST` and `HOST` are not mapped to `HOSTNAME` by `start`.

## `framekit migrate-assets`

Moves template assets from the deprecated layout to the flat layout: `assets/common/<key>.<ext>` becomes `assets/<key>.<ext>`, and `assets/<variant>/<key>.<ext>` becomes `assets/<key>.<variant>.<ext>`. It prints each move and removes folders left empty. If any destination already exists, it reports the conflicts and moves nothing. Run `framekit check` afterwards to review `scope` and value conflicts.

```bash
pnpm framekit migrate-assets
```

## `framekit browser install`

Installs the Chromium headless shell used by server-side rendering. `--with-deps` additionally asks Playwright to install system dependencies, which may require root or equivalent package privileges on Linux.

```bash
pnpm framekit browser install
pnpm framekit browser install --with-deps
```

The command honors `PLAYWRIGHT_BROWSERS_PATH`. The other `framekit` commands do not download browser binaries.

See [create a template](/en/users/guides/create-template), [Use Studio](/en/users/guides/use-studio), [deployment runtime](/en/users/deployment/runtime), and the [server package API](/en/users/reference/package-api/server).
