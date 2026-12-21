# Image Fields

`field.image` holds an image URL string. It resolves like any other field: the value comes from an edit, the selected variant's `content`, or the field's `defaultValue`. Template asset files are shorthand for those code values.

```tsx
fields: {
  hero: field.image({ label: 'Hero image' }),
  logo: field.image({ label: 'Logo', defaultValue: './assets/logo.svg' }),
  badge: field.image({ label: 'Badge', defaultValue: '/assets/logos/badge.svg' }),
},
content: {
  launch: { hero: './assets/hero-launch.webp' },
  product: {}
}
```

## Value Forms

- `./assets/<file>`: a file in the template's `assets` directory. FrameKit copies it, resolves it to a public URL, and `framekit check` fails when it is missing or outside `./assets/`.
- `/assets/<category>/<file>`: a project-wide file under `public/`, served as-is and not validated.
- `https://...`: a remote URL. The render API fetches it only from hosts in `FRAMEKIT_ALLOWED_IMAGE_HOSTS`.

## Asset Layout

Keep files directly in the template's `assets` directory:

```text
src/templates/social-card/
├── template.tsx
└── assets/
    ├── logo.svg          ← default for every variant (same as defaultValue)
    ├── hero.webp         ← default for every variant
    └── hero.launch.webp  ← only variant "launch" (same as content.launch.hero)
```

A file named `<fieldKey>.<ext>` supplies the field's default; `<fieldKey>.<variant>.<ext>` supplies the value for one variant. Supported extensions: `.avif`, `.gif`, `.jpeg`, `.jpg`, `.png`, `.svg`, `.webp`. Only one file may fill each slot. Any other valid file name works when referenced explicitly with `./assets/<file>`.

Prefer the explicit `./assets/...` reference when a reader of `template.tsx` should see where the image comes from; use the naming convention for per-variant images that designers replace often.

## Precedence

For each image field and variant, the first available value wins:

1. an edit (Studio session or render request data; `''` removes the image);
2. `content[variant][key]`;
3. `assets/<key>.<variant>.<ext>`;
4. `defaultValue`;
5. `assets/<key>.<ext>`.

Code values win over files. `framekit check` warns when both define the same slot; remove one of them.

## Render

Read images from `data`; each image field already holds the URL resolved for the selected variant:

```tsx
render({ data, width, height }) {
  return (
    <div style={{ width, height }}>
      {data.hero && <img src={data.hero} alt="" />}
    </div>
  )
}
```

The `assets` render prop is deprecated. Generated copies live under `public/framekit/templates/<template-slug>/`; the source of truth remains `src/templates/**/assets`.

## Deprecated Forms

- `assets/common/<key>.<ext>` and `assets/<variant>/<key>.<ext>` still resolve, but `framekit check` warns. Run `framekit migrate-assets` to rename them to `assets/<key>.<ext>` and `assets/<key>.<variant>.<ext>`.
- `scope` on `field.image` is deprecated; `'common'` still ignores variant files. Name the file instead.
- `field.image` no longer accepts `placeholder`.

## Studio Uploads

The image control shows the preview and its source (session, variant content, variant file, default value, default file, or none) with the file path or code location. Users can upload (button or drag and drop), paste a URL, remove the image (only when the field sets `required: false`), or restore the resolved value. An upload is a session image: stored in the browser with the other editor edits and used for export, including in production. In development, a session image also shows "Save to the template":

- **Variant**: writes `assets/<key>.<variant>.<ext>` (development only).
- **Default**: writes `assets/<key>.<ext>` (development only).

File targets go through the local `POST /framekit/assets` endpoint, accept PNG, JPEG, WebP, or GIF up to 8 MB, verify the file signature, replace any file for the same slot (including deprecated-layout files), regenerate the manifest, and reload Studio, which confirms the save with a toast. A target is disabled when a code value such as `content.en.hero` would still win in the selected variant. Studio does not accept SVG uploads.

## Missing And Invalid Assets

An image with no resolved value renders the template's empty-value behavior. A required empty image fails data validation during `framekit check` or export. `framekit check` also reports missing `./assets` references, files that match no image field or variant, and deprecated layouts. If an image cannot load in Studio, the control shows its load error.
