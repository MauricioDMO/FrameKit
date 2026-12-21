# Changelog

## Unreleased

### Fixed

- Studio no longer offers "Remove" on required image fields, so the preview
  never renders a required image with an empty `src`. Optional image fields
  (`required: false`) can still be removed; guard them in the template with
  `{data.image && <img src={data.image} />}`.

## 2.0.0

This release also includes `@mauriciodmo/create-framekit` 2.0.0.

This release contains breaking changes to image fields in
`@mauriciodmo/framekit`. To update an existing project, see the
[v1.1.x to v2.0.0 migration guide](https://framekit.mauriciodmo.com/en/users/migrations/v11-to-v20).

### Changed

- **BREAKING:** Image fields resolve with the same precedence as every other
  field: edit, then variant `content`, then `defaultValue`. Template asset
  files are shorthand for those values: `assets/<field>.<variant>.<ext>` fills
  the variant value and `assets/<field>.<ext>` the default. Code values and
  Studio or API edits now win over asset files; before, a discovered file
  replaced them. `framekit check` warns about every slot defined both ways.
- **BREAKING:** `field.image` no longer accepts `placeholder`, and custom
  `EditorMessages` objects need the new `image*` labels.
- Template assets live directly in `assets/`. The `assets/common/` and
  `assets/<variant>/` folders still work but are deprecated; run
  `framekit migrate-assets` to rename the files. `scope` on `field.image` and
  the `assets` render prop are deprecated: name the file, and read images from
  `data`.
- An empty string for an image field in render or MCP data now removes the
  image instead of returning `unsupported_image`.
- The Studio choice-field control uses the styled FrameKit dropdown, matching
  the light and dark themes, in browsers that support customizable selects.
- Switching the Studio theme fades the whole interface together instead of
  animating only inputs and buttons.
- `Ctrl+B` (`⌘B` on macOS) toggles the Studio sidebar: opening it focuses the
  template tree, closing it focuses the content editor. Arrow keys move through
  the tree; Right opens a folder and Left closes it or returns to its parent.
  Space opens the focused template while keeping focus in the tree; Enter
  opens it and moves focus to the content editor. `Ctrl+Shift+E` focuses the
  open template in the tree. Switching templates from the tree no longer
  reloads the Studio page, so focus and the sidebar state are kept.
- Refreshed the Studio sidebar look. Focus rings now appear only for keyboard
  focus, not after mouse clicks.

### Added

- Studio template search: `Ctrl+K` (`⌘K` on macOS) or **Search templates**
  in the sidebar opens a switcher that filters templates by title or folder
  and opens the chosen one with the keyboard or pointer.
- Studio shows **Recent** (the last three templates opened in the browser) and
  **Pinned** templates above the template tree. `Ctrl+Alt+P` (`⌘⌥P` on macOS)
  pins or unpins the open template, or the highlighted search result.
- `defaultValue` and `content` accept template files as `./assets/<file>`;
  `framekit check` fails when the file does not exist.
- `framekit check` reports image asset problems: missing references, files
  that match no image field or variant, deprecated layouts, and conflicts
  between code values and files, with suggested names.
- `framekit migrate-assets` moves deprecated-layout files to the new names and
  changes nothing when a destination already exists.
- The Studio image control shows where the image comes from and can upload an
  image or paste a URL, remove the image, or restore it. Uploads stay in the
  browser session, also work in production, and are used by export; in
  development a session image can then be saved to the variant file or the
  default file, confirmed with a toast.
- MCP `get_template` reports each image field's `source`, and successful
  `validate_template_data` results include `imageSources`.
- `@mauriciodmo/create-framekit`: the example template keeps its image at
  `assets/hero.svg` and references it with `defaultValue: './assets/hero.svg'`.
  Generated projects need `@mauriciodmo/framekit` 2.0.0.

### Fixed

- Dragging the Studio preview over an image now pans the canvas instead of
  starting the browser's native image drag.

## 1.1.0

This release has no breaking changes. To update an existing project and add
the MCP server, see the
[v1.0.x to v1.1.0 upgrade guide](https://framekit.mauriciodmo.com/en/users/migrations/v10-to-v11).

### Added

- Templates accept an optional `renderMode: 'static' | 'dynamic'` in
  `defineTemplate`. `'dynamic'`, the default when omitted, keeps the current
  export path, so existing templates render exactly as before. `'static'`
  renders the template once on the server as a React Server Component and the
  capture browser loads it without JavaScript or hydration, cutting about
  120 ms from a normal export. `render` must then be a pure function of its
  props: templates that measure layout, draw on a canvas, or use browser APIs
  must stay `'dynamic'`. There is no automatic fallback: a static template that
  throws while rendering returns `500 render_failed` with the cause in the
  server log, and `framekit check` and `framekit build` render every static
  template with each content variant so those errors appear before deployment.
  See the [template reference](https://framekit.mauriciodmo.com/en/users/reference/template#render-mode).
- `framekit generate` writes `browser-render-client.tsx` next to
  `render-client.tsx`, which is now a server module built with the new
  `createServerRenderClient` export of `@mauriciodmo/framekit/server`. Existing
  render pages need no change. `renderTemplateImage` accepts the template's
  `renderMode`.
- `@mauriciodmo/framekit/mcp` exports `createFrameKitMcpHandler(templates)`, a
  stateless Model Context Protocol server for a Next.js route. Studio and
  generated projects mount it at `/api/mcp`. Agents can list templates, read
  each field's kind, required state, default, effective per-variant value, and
  constraints, validate a payload without rendering, and get a small JPEG
  preview of the whole canvas or of a zoomed region. Previews are rasterized
  once at output size, so they cost about the same for any canvas: an
  8192×8192 poster previews in under a second, against several seconds for its
  full PNG. The preview's pixel budget keeps wide banners legible. The full PNG still comes from
  `POST /api/framekit/images/render`. The endpoint follows
  `FRAMEKIT_AUTH_ENABLED`: when it is `true`, requests need a FrameKit API token
  as a Bearer credential.
- `renderTemplateImage` from `@mauriciodmo/framekit/server` accepts an optional
  `preview: { scale, region?, quality? }`. With it, the function returns one
  scaled-down JPEG capture instead of the full-resolution PNG.
- `create-framekit` asks, in a multiple selection, which MCP clients to
  configure for the new project: OpenCode, Codex, or Claude Code. It writes
  `opencode.json`, `.codex/config.toml`, or `.mcp.json` pointing at
  `http://localhost:3000/api/mcp`, with the API token read from
  `FRAMEKIT_TOKEN`. The default configures none; `--mcp opencode,codex,claude-code`,
  `--mcp all`, or `--mcp none` selects them non-interactively, and `-y` or `-n`
  alone configures none.
- Generated projects include an `fk-render` agent skill that documents the
  render API, curl usage, and MCP client setup. It bundles a dependency-free
  `scripts/render.mjs` that renders a template and saves the PNG locally.

### Changed

- Large image exports render 2–4× faster and Chromium's peak memory drops by
  about half: tiles are captured with fast lossless PNG encoding in strips of
  at most 4 megapixels and joined once (an 8192×8192 poster: ~22 s → ~9 s;
  Chromium peak with a banner and a poster in parallel: ~1.2 GB → ~0.6 GB).
  Canvases between 4 and 16 megapixels are now captured in tiles, so `vh`/`vw`
  units in those templates resolve against the tile viewport, as they already
  did above 16 megapixels. Viewport-relative measurements (`vh`, `vw`,
  `h-screen`, `position: fixed`) are not recommended in templates; size artwork
  from the `width` and `height` render props instead.
- Uploaded and remote image inputs stay in server memory as bytes and are
  served to the render browser directly instead of travelling through the
  render page as base64 data URLs (previously twice). With a 5 MB photo the
  server's peak memory per render drops from ~330 MB to ~200 MB, with identical
  pixels. `prepareRenderInputs` keeps returning data URLs unless it receives the
  new `inputImages` map.
- Renders beyond `FRAMEKIT_MAX_CONCURRENT_RENDERS` now wait in a first-in,
  first-out queue instead of failing immediately. `FRAMEKIT_MAX_QUEUED_RENDERS`
  (default `8`, `0` restores immediate rejection) bounds the queue; a full queue
  still returns `503 render_capacity_exhausted`, and queued time counts toward
  `FRAMEKIT_RENDER_TIMEOUT_MS`.
- The render browser closes after 60 seconds without image renders, releasing
  its memory, and the server then runs a garbage collection; the next render
  relaunches the browser automatically. `FRAMEKIT_BROWSER_IDLE_TIMEOUT_MS`
  configures the delay.
- `framekit start`, `framekit dev`, and the generated Dockerfile tune glibc's
  allocator (`MALLOC_ARENA_MAX`, `MALLOC_MMAP_THRESHOLD_`,
  `MALLOC_TRIM_THRESHOLD_`) so large render buffers return to the operating
  system. Values already set in the environment take precedence. On Linux with
  glibc, `framekit dev` relaunches itself once to apply them; it stays a single
  process on other platforms and while a debugger is attached. Together with
  the idle browser close, the server's idle memory after extreme renders drops
  from about 600 MB to about 130 MB, and Chromium's ~160 MB is released.
- Image render responses include a `Server-Timing` header with the duration of
  each render phase (`queue`, `browser`, `load`, `ready`, `settle`, `capture`,
  `encode`).
- Image rendering no longer keeps sharp's operation cache in memory, and
  Chromium no longer relies on `/dev/shm`, avoiding crashes in containers with
  a small shared-memory segment.
- The generated `.env.example` sets `FRAMEKIT_RENDER_TIMEOUT_MS=60000`, matching
  the default required by tiled captures, and lists the new render variables.
- New projects use Next.js 16.5.3 instead of 16.3.5, which includes the
  December 2026 Next.js security fixes. The supported `next` peer range is
  still `>=16 <17`. `@mauriciodmo/framekit` now requires `sharp` `^0.35.6`, the
  version Next.js 16.5 installs, so projects share one copy of its native
  binary.

### Fixed

- Synchronize user editor fields before interaction when user data changes.

## 1.0.1

### Fixed

- Large image exports now capture the full canvas instead of silently clipping
  scaled artwork. The default render timeout is 60 seconds to allow tiled captures.

## 1.0.0

### Changed

- **BREAKING:** Authentication is disabled by default when
  `FRAMEKIT_AUTH_ENABLED` is absent or `false`. Set it to `true` before
  upgrading a private deployment that must keep Studio and image rendering
  protected. See the [v0.8.x to v1.0.0 migration guide](https://framekit.mauriciodmo.com/en/users/migrations/v08-to-v10).
- **BREAKING:** Templates now use the canonical contract: required `meta` and
  `variants`, field-only `content`, and the singular `field` API. Text fields are
  multiline; choices must match declared options, booleans remain booleans, and
  numeric values are not coerced from strings.
- **BREAKING:** Explicit variants replace locale-shaped template selection.
  Editor state uses `framekit:<slug>:v2`; existing `v1` state is discarded.
- Generated template registry entries include validated metadata, dimensions,
  variants, and assets. `framekit dev`, `check`, and `build` regenerate the
  registry; `start` does not. The former top-level `title`, `templateManifest`,
  and `templateRegistry` outputs are removed.
- Studio now presents template metadata and variant-aware editing, typed native
  controls, localized navigation, and account, API-token, and administrator
  user-management screens for authentication-enabled deployments.
- Added `POST /api/framekit/images/render` for server-side PNG generation. It
  accepts session or API-token credentials when authentication is enabled, and
  follows the open-mode default otherwise. `framekit browser install` installs
  the pinned Chromium runtime used for rendering.
- `FrameKitNavigation` accepts an optional `pathname` prop for current-item
  highlighting and automatic expansion of folders containing it. Existing calls
  without the prop remain valid but render with no item marked current.
