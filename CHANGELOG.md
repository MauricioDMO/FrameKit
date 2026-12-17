# Changelog

## Unreleased

### Changed

- Large image exports render 2.5–4× faster and Chromium's peak memory drops by
  about 40%: tiles are captured with fast lossless PNG encoding in strips of at
  most 4 megapixels and joined once. Canvases between 4 and 16 megapixels are
  now captured in tiles, so `vh`/`vw` units in those templates resolve against
  the tile viewport, as they already did above 16 megapixels.
- `framekit start` and the generated Dockerfile tune glibc's allocator
  (`MALLOC_ARENA_MAX`, `MALLOC_MMAP_THRESHOLD_`, `MALLOC_TRIM_THRESHOLD_`) so
  large render buffers return to the operating system: the server's idle
  memory after extreme renders drops from about 1.5 GB to 650 MB with no
  latency change. Values already set in the environment take precedence.
- The render browser now closes after 60 seconds without image renders,
  releasing its memory; the next render relaunches it automatically.
- Image rendering no longer keeps sharp's operation cache in memory, and
  Chromium no longer relies on `/dev/shm`, avoiding crashes in containers with
  a small shared-memory segment.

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
