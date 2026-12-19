# Using FrameKit Studio

## Catalog

- Studio is a browser editor for template content, preview, and PNG export.
- Pass the generated `templates` array directly to Studio. Each `TemplateRegistryEntry` supplies the slug, segments, `meta`, dimensions, variants, assets, and lazy `load`; Studio loads and validates the definition and rejects registry dimension mismatches. Its `segments` create compact nested folders, and `entry.meta.title` is the canonical title for both navigation and the selected editor heading; do not derive a display title from the slug or create a parallel registry. Navigation nodes are alphabetized by title, folders start expanded, and selecting a template opens `/editor/<slug>`.
- Folder expansion is persisted in the browser. Expanded folder child groups alone show scope lines; template links do not. The Templates and Brand route tabs use stack and tag icons, and the tree preserves `aria-current`, `aria-expanded`, keyboard operation, and visible focus. `Ctrl/Cmd+K` (or the sidebar **Search templates** button) opens a template-only switcher that filters manifest titles, folder paths, and slugs without loading template modules. Above the tree, **Pinned** and **Recent** (last three opened, excluding the current and pinned ones) are stored as slugs in `localStorage` under `framekit:pinned-templates:v1` and `framekit:recent-templates:v1`; Each tree template has a pin toggle to the right of its name (always visible when pinned or open, otherwise on hover/focus at `lg`); `Ctrl/Cmd+Alt+P` pins or unpins the open template or the highlighted switcher result.
- Selected-template metadata displays optional `meta.description`, `meta.marketingDescription`, and `meta.tags` only when present, with functional and marketing descriptions kept distinct.

## Access modes

- FrameKit is open by default. When `FRAMEKIT_AUTH_ENABLED` is missing or
  `false`, `/editor` and `/brand` work without a session, `/login` redirects to
  `/editor`, `/settings` and the access API are not found, and image rendering
  accepts no credential while retaining server-side renderer defenses.
- Set `FRAMEKIT_AUTH_ENABLED=true` to enable users, sessions, API tokens, and
  protected Studio/access routes. Only in this mode do
  `FRAMEKIT_ADMIN_PASSWORD` and `FRAMEKIT_ADMIN_USERNAME` bootstrap the first
  administrator. The value must be exactly `true` or `false` when set.
- Development uploads remain same-origin protected in both modes. Authenticated
  mode also requires the active same-origin Studio session.

## Variants and interface localization

- **Variant** selects the template content variant and is labeled `Variant`/`Variante`. For a new editor state, `definition.variants.default` selects the initial variant. Variant keys may be any string; each variant has separate values. Option text is `definition.variants.labels?.[key] ?? key`, in content-key order.
- At resolution time, an unknown variant is an error, not a silent fallback; an invalid persisted selection is discarded and a new state uses the declared default. **Studio interface locale** changes Studio labels and messages, supports English (`en`) and Spanish (`es`), and is independent from the selected template variant. The `locale` cookie takes precedence over `Accept-Language`; only an English-prefixed value selects English.
- Edits are stored in browser `localStorage` under the exact key `framekit:<slug>:v2`, with edits grouped by variant. The old `v1` format is not read or migrated; no v1 compatibility is promised.
- Malformed top-level persisted state or an invalid selected variant is discarded. Unknown saved fields and variants, malformed variant entries, wrong-typed values, and invalid persisted numbers are ignored. On definition refresh, recognized variants and fields with accepted runtime types are rebased to the new definition; a valid selected variant is preserved and an invalid one resets to `variants.default`.
- Saved choice values are filtered against the current option list. A stale choice is discarded while sibling edits remain, allowing the variant content or field default to resolve.
- **Reset** clears only the selected variant's edits. Changing the variant also clears displayed validation errors.

## Fields and preview

- Field definitions select six controls: text uses a textarea and stores a string; number uses a native number input by default or a native range slider for `control: 'slider'` and stores a finite number (slider definitions require explicit `min` and `max`); choice uses a native select and stores a declared string; boolean uses a native checkbox presented as a switch and stores a real boolean; color uses a native color picker plus hexadecimal text input and stores a string; image uses a preview control that shows the value's source and can upload to the session, a variant file, or the default file, paste a URL, remove, or restore, and stores a URL string. Text values preserve newlines and may declare length limits. Choice values follow declared order and invalid values return `invalid_choice`; boolean string substitutes return `invalid_boolean`.
- An incomplete number input draft stays local to the number control and never enters committed editor data. Preview/render use only resolved committed typed data. Export and copy validate finite numbers, declared bounds, and `step` (default `1`); required text, color, and image values reject empty strings, while those fields accept empty values with `required: false`. Choices require declared option strings and booleans require real booleans.
- Image resolution and uploads are documented in [Image Fields](../../fk-templates/references/image-fields.md).
- The preview fits the available area without exceeding 100%, with a 10% minimum. Hold Ctrl while scrolling to zoom from 10% to 400% around the pointer; drag to pan. **Actual size** sets 100%; **Fit to view** refits. Resize refitting only runs in fit mode.

## Export and theme

- Export and Copy PNG validate current resolved committed data first and focus the first invalid field. They then send the selected template, variant, and user edits to `POST /api/framekit/images/render`; in open mode the request needs no credential, while authenticated mode uses the active same-origin `framekit_session` cookie. Direct API callers use `Authorization: Bearer <API_TOKEN>` only when authentication is enabled. Download uses the returned PNG Blob and Copy writes that Blob to the clipboard when supported.
- The download name replaces `/` in the slug with `-`, for example `social-instagram-post.png`.
- Export uses the server renderer and exposes no alternate format, scale, or DPI control. The preview remains local. The server-side path requires the Chromium headless shell installed explicitly with `framekit browser install`; see the [CLI reference](../../../../en/reference/cli.md#framekit-browser-install) for browser installation and runtime configuration.
- If the image API reports a render-configuration or authentication failure, see [Studio troubleshooting](./troubleshooting.md) and the [public API reference](../../../../en/reference/public-api.md).
- The theme uses the `theme` cookie or browser color-scheme preference. Settings toggles it and persists the choice for one year.

## States

Studio can show empty, loading, invalid-definition, data-error, upload-error, export-error, load-error, and not-found states. Raw loader errors are not exposed: localized template or brand load messages are shown instead. A not-found slug is a localized visual state, not an HTTP 404 page.
