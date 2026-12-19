---
title: Template reference
description: Reference the current FrameKit template definition, fields, variants, assets, rendering, and validation contracts.
sidebar:
  order: 1
---

This is the current public template contract. Import template builders and types from `@mauriciodmo/framekit`.

## Definition

```tsx
import { defineTemplate, field } from '@mauriciodmo/framekit'

export default defineTemplate({
  meta: { title: 'Square promotion' },
  width: 1200,
  height: 630,
  fields: {
    title: field.text({ label: 'Title' })
  },
  variants: {
    default: 'en',
    labels: { en: 'English' }
  },
  content: {
    en: { title: 'Hello' }
  },
  render ({ data, variant, width, height }) {
    return <article style={{ width, height }}>{data.title} ({variant})</article>
  }
})
```

The accepted top-level keys are `meta`, `width`, `height`, `fields`, `variants`, `content`, `renderMode`, and `render`. Unsupported properties are rejected. `meta` and `variants` are required. `content` must have at least one entry, and `render` must be a function. `renderMode` is optional; see [render mode](#render-mode).

### Metadata

`meta.title` is required and must be a non-empty string. The only optional metadata keys are:

- `description`, a string describing the template;
- `marketingDescription`, a string describing the communication goal; and
- `tags`, an array of strings.

The directory name is not a metadata fallback. Invalid or missing `meta.title` fails validation.

### Dimensions

`width` and `height` must each be positive, finite integers. They define the fixed output size and are passed to `render` as typed values.

#### Avoid viewport-relative measurements

Size and position artwork from `width` and `height`, percentages of the canvas, or fixed pixel values. Viewport-relative measurements are not recommended: `vh`, `vw`, `dvh`, `svh`, `lvh`, `vmin`, `vmax`, Tailwind's `h-screen`, `min-h-screen`, and `w-screen`, `position: fixed`, `bg-fixed`, and `window.innerWidth`/`innerHeight`.

The viewport is never guaranteed to match the canvas. Studio's preview uses the editor window, and image exports larger than 4 megapixels (4,194,304 pixels, for example 3840×2160) are captured in strips whose viewport covers only part of the canvas. In those cases `100vh` measures the strip rather than the canvas, and fixed elements repeat or shift between strips.

```tsx
// Not recommended: depends on the viewport
<article className="h-screen w-screen">…</article>

// Recommended: depends only on the canvas
<article style={{ width, height }}>…</article>
```

## Content and variants

`content` is a non-empty record of arbitrary, template-owned keys. Each entry is a partial record of values from `fields`; unknown field keys are invalid. `variants.default` is a required non-empty string and must name a content entry. `variants.labels` is optional, and each key must name a content entry with a non-empty string label.

The keys are not restricted to language codes. `language`, `en`, and `es` have no reserved template semantics. A template can use them as ordinary field or variant keys, or choose names such as `moon`, `fjord`, `desktop`, or `variant-a`.

At render time, values are applied in this order:

1. field defaults;
2. values from `content[variant]`; then
3. user edits.

Image fields also use template asset files. The image order is edit, `content[variant][key]`, `assets/<key>.<variant>.<ext>`, `defaultValue`, `assets/<key>.<ext>`, and then `''`; see [Assets](#assets).

String fields without a default begin as `''`, booleans without a default begin as `false`, and number fields require a finite numeric default. Values supplied by content or edits must already match the field's runtime type.

Use the public helpers when resolving data programmatically:

```tsx
import { getDefaultValues, getVariants, resolveTemplateData } from '@mauriciodmo/framekit'
import type { TemplateDefinition } from '@mauriciodmo/framekit'

declare const definition: TemplateDefinition

const defaults = getDefaultValues(definition.fields)
const variants = getVariants(definition)
const data = resolveTemplateData(definition, variants[0], {})
```

`resolveTemplateData` rejects an unknown variant, unknown field key, non-plain edits object, or value with the wrong runtime type.

## Fields

The definition property is named `fields`; the public builder namespace is singular, `field`. The six kinds are `text`, `number`, `boolean`, `choice`, `color`, and `image`.

### Shared string fields

Text, color, and image fields accept `label`, optional string `defaultValue`, and optional `required`. Text and color fields also accept an optional `placeholder`; image fields do not. They are required by default. `required: false` allows an empty string. A required empty value is checked after trimming.

### `text`

`field.text` preserves newlines. Optional `minLength` and `maxLength` must be finite non-negative integers, and `minLength` cannot exceed `maxLength`. Data validation measures length before trimming.

```tsx
field.text({
  label: 'Description',
  placeholder: 'Write something...',
  minLength: 1,
  maxLength: 240
})
```

### `number`

`field.number` requires a finite numeric `defaultValue` and does not accept `required`. It also accepts an optional string `placeholder`. Optional `min` and `max` are finite bounds and must be ordered when both are present. `step` is finite and positive and defaults to `1`. `control` is `'input'` by default or `'slider'` for a native range control. Slider fields require explicit finite `min` and `max` bounds.

Number defaults, content values, edits, resolved data, and render props must be finite numbers. Numeric strings are rejected. Values must satisfy the declared bounds and step. The `placeholder` is passed to the native number input; the slider control does not render a placeholder.

```tsx
field.number({
  label: 'Opacity',
  defaultValue: 100,
  min: 0,
  max: 100,
  step: 1,
  control: 'slider'
})
```

### `boolean`

`field.boolean` accepts `label` and an optional boolean `defaultValue`. The default is `false`. Boolean values are not coerced from strings or numbers.

```tsx
field.boolean({ label: 'Show logo', defaultValue: true })
```

### `choice`

`field.choice` requires a non-empty ordered `options` array. Each option has a unique, non-empty string `value` and a non-empty string `label`; `defaultValue` must match an option value. Choice fields do not accept `required`, `control`, or `step`; values are not trimmed or coerced.

```tsx
field.choice({
  label: 'Alignment',
  options: [
    { value: 'left', label: 'Left' },
    { value: 'center', label: 'Center' },
    { value: 'right', label: 'Right' }
  ],
  defaultValue: 'center'
})
```

### `color`

Data validation trims the submitted string before checking it. After trimming, non-empty color values must match six-digit hexadecimal `#RRGGBB`, case-insensitively.

```tsx
field.color({ label: 'Background color', defaultValue: '#173d31' })
```

### `image`

`field.image` accepts `label`, `defaultValue`, and `required`. Passing `placeholder` is a TypeScript error. The value is a browser URL string after resolution. `defaultValue` and `content` values may be:

- a template-relative file such as `./assets/logo.svg`, which must start with `./assets/` and exist;
- a root-relative public path such as `/assets/logos/brand.svg`; or
- a remote URL. The render API fetches it only when its host is listed in `FRAMEKIT_ALLOWED_IMAGE_HOSTS`.

```tsx
field.image({ label: 'Hero image' })
field.image({ label: 'Logo', defaultValue: './assets/logo.svg' })
```

`scope: 'common' | 'variant'` is deprecated. It is still honored, and `scope: 'common'` ignores variant files, but `framekit check` warns. Name the file instead.

## Assets

Template-local images are direct files in `assets/` beside `template.tsx`. Supported extensions are `.avif`, `.gif`, `.jpeg`, `.jpg`, `.png`, `.svg`, and `.webp`. Asset names must match `[A-Za-z0-9][A-Za-z0-9._-]*`. For a field key without a dot:

- `assets/<key>.<ext>` is equivalent to the field's `defaultValue` and applies to every variant;
- `assets/<key>.<variant>.<ext>` is equivalent to `content.<variant>.<key>`. The variant name matches `[A-Za-z0-9][A-Za-z0-9_-]*`.

A code value wins over a file in the same position. Files referenced from code with `./assets/<file>` may use any valid name. Generated public URLs have the form `/framekit/templates/<slug>/<file>`. Public files are not scanned and may be referenced with root-relative values such as `/assets/logos/brand.svg`.

The deprecated `assets/common/<key>.<ext>` and `assets/<variant>/<key>.<ext>` layout is still read. Move it with `framekit migrate-assets`.

The public `TemplateAssetManifest` shape is:

```ts
interface TemplateAssetManifest {
  /** Default files by field key. */
  common: Record<string, string>
  /** Variant files by variant and field key. */
  variants: Record<string, Record<string, string>>
  /** Every template asset file by template-relative path, such as `assets/hero.en.webp`. */
  files?: Record<string, string>
}
```

## Render props

`render` receives `TemplateRenderProps` containing only:

- `data`, inferred from the declared fields;
- `assets`, the generated manifest. It is deprecated: image fields in `data` already hold the URL resolved for the selected variant;
- `variant`, one of the content keys;
- `width`, the definition width; and
- `height`, the definition height.

```tsx
import type { TemplateRenderProps } from '@mauriciodmo/framekit'

type Props = TemplateRenderProps
```

The renderer returns a React node and should use the supplied fixed dimensions for its output canvas. It does not receive field descriptors, edits, or locale state.

## Render mode

`renderMode` controls how image exports capture the template. It accepts `'static'` or `'dynamic'`. When it is omitted, the mode is `'dynamic'`. Studio's editor preview always renders in the browser, whatever the mode.

```tsx
export default defineTemplate({
  meta: { title: 'Square promotion' },
  width: 1080,
  height: 1080,
  renderMode: 'static',
  fields: { title: field.text({ label: 'Title' }) },
  variants: { default: 'en' },
  content: { en: { title: 'Hello' } },
  render ({ data, width, height }) {
    return <article style={{ width, height }}>{data.title}</article>
  }
})
```

| Mode | How an export is captured | Choose it when |
| --- | --- | --- |
| `'dynamic'` (default) | The capture browser loads the render page with its JavaScript, mounts the template, runs its effects, and then captures it. | The template measures, draws, or loads anything in the browser, or you have not checked that it is pure. |
| `'static'` | The server renders the template once as a React Server Component. The capture browser loads that HTML without any JavaScript and only applies CSS, loads fonts and images, and captures it. A normal export (1200×630 or 1440×1440) is about 120 ms faster. | `render` is a pure function of its props. |

FrameKit never chooses or switches the mode for you. Because the default is `'dynamic'`, upgrading FrameKit does not change the output of an existing template.

### The `'static'` contract

`render` must be a pure function of `data`, `assets`, `variant`, `width`, and `height`, styled with Tailwind classes, `style`, or the project's global CSS. React runs it once on the server, without a DOM. The page keeps the same document, `<html>` and `<body>` styles, and stylesheets as a dynamic capture, so a pure template produces identical pixels in both modes.

These work in a static template:

- Tailwind classes, including `@theme` tokens, `style`, and CSS variables.
- `<img>`, CSS `url()`, inline SVG, and fonts declared with `@font-face`.
- `useMemo`, `useId`, `use(promise)`, `lazy`, async components, and `<Suspense>`. The capture waits until every Suspense boundary has finished.
- Client components (`'use client'`), which render with their initial state. Their effects never run.
- `QRCode` from `@mauriciodmo/framekit/qr`, which generates its SVG synchronously.

Template modules are also loaded by the server's image route, where React Server Components rules apply. Importing `useState`, `useEffect`, or other client-only hooks directly in a template file fails the Next.js build in either mode; move that code into a `'use client'` component.

Keep these templates in `'dynamic'`:

| Fails with an error on the server | Renders differently, without an error |
| --- | --- |
| Using `window`, `document`, `navigator`, `localStorage`, `matchMedia`, or `canvas` while rendering or importing | Fitting text by measuring it in `useLayoutEffect` or `useEffect` (`react-textfit`, `use-fit-text`) |
| Libraries that touch the DOM when they are imported | Drawing on a `<canvas>` in an effect (Chart.js, ECharts, `QRCodeCanvas`) |
| `useSyncExternalStore` without `getServerSnapshot` | State computed, or data loaded, in an effect |
| | Positioning elements with `getBoundingClientRect` |
| | CSS-in-JS that injects styles in the browser (styled-components, Emotion without SSR) |
| | Fonts loaded by JavaScript (`FontFace`, webfontloader) |

### Errors

There is no automatic fallback. If a static template throws while it renders on the server, the export responds `500 render_failed`, and the cause is written to the server log. Switching the mode silently would hide the error.

`framekit check`, and therefore `framekit build`, renders every static template on the server with each content variant, without a browser, so errors thrown while rendering appear before deployment. Differences that do not throw are not detected; compare an export in both modes before declaring a template `'static'`.

## Discovery and generated registry

Templates are discovered recursively below `src/templates/`. Hidden directories and directories beginning with `_` are skipped. Other segments must match `^[a-z0-9]+(?:-[a-z0-9]+)*$`. A directory containing `template.tsx` is a template boundary. Its slash-separated path becomes `slug`, and discovered templates are sorted by slug.

Generation writes `src/generated/framekit/templates.ts` and copies discovered image files to `public/framekit/templates/`. Each `TemplateRegistryEntry` contains:

```ts
import type { TemplateAssetManifest, TemplateDefinition, TemplateMeta, TemplateVariants } from '@mauriciodmo/framekit'

interface TemplateRegistryEntry {
  slug: string
  segments: string[]
  meta: TemplateMeta
  width: number
  height: number
  variants: TemplateVariants
  variantKeys: string[]
  assets: TemplateAssetManifest
  load: () => Promise<{ default: TemplateDefinition }>
}
```

The `load` function is lazy. Generated registry files are disposable and must not be edited manually.

## Validation

`defineTemplate` runs definition validation. `validateTemplateDefinition` checks the top-level shape, metadata, dimensions, fields, variants, content, field types, numeric bounds and steps, and the render function. `validateTemplateData` checks resolved values.

Data validation reports structured error codes rather than localized strings:

```ts
import { validateTemplateData } from '@mauriciodmo/framekit'
import type { TemplateDefinition } from '@mauriciodmo/framekit'

declare const definition: TemplateDefinition
declare const data: Record<string, string | number | boolean>

const errors = validateTemplateData(definition, data)
```

Codes include `required`, `invalid_number`, `number_too_small`, `number_too_large`, `invalid_step`, `text_too_short`, `text_too_long`, `invalid_color`, `invalid_choice`, and `invalid_boolean`.

The CLI check validates every discovered template and every content variant:

```bash
pnpm framekit check
```

It generates first, resolves each variant with no edits, and validates the resolved data. For templates with `renderMode: 'static'`, it also renders each variant on the server and reports `static render failed` with the error message when rendering throws. The check also reports image asset diagnostics. It fails when a `./` image reference does not start with `./assets/` or names a missing file. It warns about the deprecated asset layout, deprecated `scope`, files that match no image field, files for a non-image field or an unknown variant, variant files ignored by `scope: 'common'`, unreferenced files outside the naming convention, and code values that override a file. `pnpm framekit dev`, `pnpm framekit check`, and `pnpm framekit build` generate automatically. `pnpm framekit start` reads existing build output and does not generate.
