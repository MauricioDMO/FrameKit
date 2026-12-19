---
title: Use image assets
description: Add default, variant, referenced, and public images to a FrameKit template.
sidebar:
  order: 3
---

Use `field.image` for an image value. Template-local images belong directly in the template's `assets` directory, beside `template.tsx`.

```text
src/templates/social-card/
├── assets/
│   ├── logo.svg
│   ├── hero.webp
│   └── hero.moon.webp
└── template.tsx
```

## Name files after the field

The file name tells FrameKit which field and variant it fills:

- `assets/<key>.<ext>` is the default image for every variant, like a `defaultValue`;
- `assets/<key>.<variant>.<ext>` applies only to that variant, like `content.<variant>.<key>`.

```tsx
fields: {
  hero: field.image({ label: 'Hero image' }),
  logo: field.image({ label: 'Logo' })
}
```

For the fields above, `assets/logo.svg` and `assets/hero.webp` apply to every variant, and `assets/hero.moon.webp` replaces the hero only in the `moon` variant. The variant part of the name must match a variant declared in `content`.

## Reference a file from code

Use a template-relative `./assets/<file>` path when a file should not follow the naming convention, or when you prefer to see the source in the definition:

```tsx
fields: {
  logo: field.image({ label: 'Logo', defaultValue: './assets/brand-mark.svg' })
},
content: {
  moon: { hero: './assets/hero-moon-night.webp' }
}
```

`framekit check` fails if a referenced file does not exist or the path does not start with `./assets/`.

## Understand which image wins

Image values follow the same precedence as other fields: a Studio or API edit, then `content[variant][key]`, then the variant file, then `defaultValue`, then the default file. A code value therefore wins over a file in the same position. If both exist, `framekit check` warns, for example:

```text
src/templates/social-card/template.tsx: advertencia: content.moon.hero y assets/hero.moon.webp definen la misma imagen; se usa content.moon.hero
```

Delete the `content` value to use the file, or delete the file.

## Use a public image

Files under `public` are not part of the template asset scan. Reference them with a root-relative URL in `defaultValue` or content:

```tsx
logo: field.image({
  label: 'Brand logo',
  defaultValue: '/assets/logos/brand.svg'
})
```

## Read the image while rendering

Each image field in `data` already holds the URL resolved for the selected variant:

```tsx
render({ data, width, height }) {
  return <img src={data.hero} alt='' style={{ width, height }} />
}
```

The `assets` render prop is deprecated; do not read `assets.common` or `assets.variants` to choose an image.

## Validate and regenerate

Regenerate after adding, renaming, or removing files, then check the project:

```bash
pnpm framekit generate
pnpm framekit check
```

`framekit check` also warns about files that match no image field (and suggests the closest field key), files for a variant that does not exist, files named for a non-image field, unreferenced files that do not follow the convention, and the deprecated `assets/common/` and `assets/<variant>/` layout. Run `pnpm framekit migrate-assets` to move deprecated files to the flat layout.

Do not edit the generated manifest or copied files. See [template assets](/en/users/concepts/templates/assets) and the [template reference](/en/users/reference/template) for the manifest and generated URL contract.
