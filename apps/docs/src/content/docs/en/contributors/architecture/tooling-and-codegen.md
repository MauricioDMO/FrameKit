---
title: Tooling and codegen architecture
description: Trace FrameKit discovery, code generation, development watching, CLI commands, and the path to a generated consumer.
---

# Tooling and codegen architecture

Tooling turns maintained project source into the registries and bindings used
by Studio and private rendering. It also owns the development server and the
`framekit` command lifecycle.

## Discovery and codegen

Discovery is filesystem-based:

- `findTemplates` walks `src/templates/` and registers a directory when it
  contains `template.tsx`.
- `findBrandComponents` walks `src/brand/` and registers a component directory
  with `component.tsx`, `preview.tsx`, and `README.md`.
- `findTemplateAssets` reads supported image files placed directly in each
  template's `assets/` directory, parses `<key>.<ext>` and
  `<key>.<variant>.<ext>` names, and still reads the deprecated
  `assets/common/` and `assets/<variant>/` folders, marking those files as
  legacy. `framekit check` passes the discovered files to
  `diagnoseTemplateAssets` for asset errors and warnings, and
  `framekit migrate-assets` renames legacy files to the flat layout.

The codegen module writes the registry and generated clients in one operation.
It validates summaries by executing template modules in a temporary directory,
creates lazy loaders for the generated registries, and synchronizes the public
asset tree. See [Generated code](/en/contributors/architecture/generated-code)
for the output contract.

## Development server

`framekit dev` creates the development server for the current working
directory. It:

1. generates the registry before starting Next.js with Turbopack;
2. adds a small Node HTTP server in front of the Next request handler;
3. handles the development-only `/framekit/assets` upload path with a valid
   same-origin session. The request names a `target`: `variant` writes
   `assets/<key>.<variant>.<ext>` and `default` writes `assets/<key>.<ext>`,
   replacing any file for the same slot, including deprecated-layout files; and
4. watches `src/templates` and `src/brand`, scheduling regeneration for file
   and directory changes.

Generation requests are coalesced while one generation is already running. The
server closes the watcher, generator, HTTP server, and Next app together.

## CLI lifecycle

The `framekit` binary uses `process.cwd()` as the project root and supports:

| Command | Responsibility |
| --- | --- |
| `framekit generate` | Discover source and write registries, clients, and copied assets. |
| `framekit check` | Generate, then validate every definition and resolved content variant, and report image asset diagnostics. |
| `framekit dev` | Generate, watch source, and run the development server. |
| `framekit build` | Check, run `next build`, and prepare standalone output and required assets. |
| `framekit start` | Run the existing standalone server without generation. |
| `framekit migrate-assets` | Move deprecated `assets/common/` and `assets/<variant>/` files to the flat layout. |
| `framekit browser install [--with-deps]` | Install the Chromium headless shell used by server-side rendering. |

The [CLI reference](/en/users/reference/cli/framekit) documents the consumer
contract. Contributors should keep command behavior aligned with the package
manifest, the generated template, and the CLI tests.

## Package build to generated consumer

The public package build produces the `dist/` files addressed by its exports.
The creator package carries the canonical template. When a consumer project is
created and its dependencies are installed, the project runs `framekit
generate` to create the project-local bindings.

```mermaid
flowchart LR
  runtimeSource["packages/framekit/src"] --> runtimeBuild["@mauriciodmo/framekit build"]
  runtimeBuild --> runtimeDist["packages/framekit/dist and bin"]
  creatorSource["packages/create-framekit/src and template"] --> creatorBuild["@mauriciodmo/create-framekit build"]
  creatorBuild --> creatorPackage["creator package with canonical template"]
  creatorPackage --> newProject["new consumer project"]
  runtimeDist --> install["consumer install resolves public exports"]
  newProject --> install
  install --> generate["framekit generate"]
  generate --> consumerOutput["generated registry, clients, and assets"]
```

The generated consumer imports public package entrypoints and its own generated
modules. A package build does not make generated project output a maintained
source tree; generation remains the consumer project's reproducible step.
