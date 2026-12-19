---
title: Generated code
description: Trace template and brand source through FrameKit discovery, generated registries, client bindings, and copied assets.
---

# Generated code

Generated files connect a consumer project's maintained source to the public
Studio and server boundaries. They are integration output, not a second
authoring implementation.

## Generation flow

```mermaid
flowchart LR
  templateSource["src/templates/**/template.tsx"] --> discovery["findTemplates"]
  brandSource["src/brand/**"] --> brandDiscovery["findBrandComponents"]
  discovery --> summaries["validate definitions and collect summaries"]
  discovery --> registry["src/generated/framekit/templates.ts"]
  brandDiscovery --> brands["src/generated/framekit/brands.ts"]
  summaries --> registry
  assetSource["template assets/ files (and deprecated common/ and variant/ folders)"] --> assetSync["remove and copy current assets"]
  assetSync --> publicAssets["public/framekit/templates/**"]
  registry --> studioClient["src/generated/framekit/studio-client.tsx"]
  registry --> renderClient["src/generated/framekit/render-client.tsx"]
  registry --> browserRenderClient["src/generated/framekit/browser-render-client.tsx"]
  browserRenderClient --> renderClient
  brands --> studioClient
```

`writeTemplateModule` performs this flow for a project root:

1. It discovers directories under `src/templates/` that contain
   `template.tsx`, turns their path segments into a slash-separated slug, and
   sorts the discovered templates by slug.
2. It executes a temporary summary module with `tsx`, validates each definition,
   and records metadata, dimensions, variants, and the declared content-key
   order.
3. It writes the `templates` registry with lazy loaders, the brand registry,
   and the generated Studio and render client bindings.
4. It discovers image assets, removes the previous
   `public/framekit/templates/` tree, copies the current files, and records the
   generated asset URLs in each registry entry: `common` for `<key>.<ext>`
   files, `variants` for `<key>.<variant>.<ext>` files, and `files` for every
   template-relative path such as `assets/hero.en.webp`.

Brand directories with a `component.tsx` are registered when they also provide
`preview.tsx` and a descriptive `README.md`. The generated brand module keeps
metadata and lazy preview loaders separate from the maintained component source.

## Generated paths

The canonical generated project contains:

```text
src/generated/framekit/
├── brands.ts
├── browser-render-client.tsx
├── render-client.tsx
├── studio-client.tsx
└── templates.ts

public/framekit/templates/
└── <template-slug>/...
```

`templates.ts` contains `TemplateRegistryEntry` metadata, assets, and lazy
definition loaders. `studio-client.tsx` binds the registries to
`FrameKitStudio`; `browser-render-client.tsx` (`'use client'`) binds the
template registry to `createRenderClient`. `render-client.tsx` is a server module
that passes the registry and that browser client to `createServerRenderClient`:
templates declared `renderMode: 'static'` render there as React Server
Components, and the rest are handed to the browser client. These graphs are
intentionally separate: the render clients do not import Studio or the brand
registry.

Asset files are copied only from the supported template asset directories. The
generated public tree can be deleted and rebuilt. Other public files are not
removed by this synchronization.

## When output changes

Generation runs in these places:

- `framekit generate` runs it explicitly.
- `framekit check` generates before validation.
- `framekit build` runs `check`, so it generates before the Next.js build.
- `framekit dev` generates once before starting and watches `src/templates` and
  `src/brand` for changes.
- `framekit start` reads the existing production output and does not generate.

Generated output is ignored and disposable. Change `template.tsx`, brand source,
or maintained asset files, then regenerate. Do not edit
`src/generated/framekit/`, `public/framekit/`, `.framekit/`, or build output by
hand. The [generated files reference](/en/users/reference/generated-files) lists
the consumer-facing paths, and the [template registry reference](/en/users/concepts/templates/generated-registry)
describes the registry entry shape.
