---
title: Template assets
description: Add discoverable template images, name them for every variant or one variant, and understand generated asset URLs.
sidebar:
  order: 5
---

Template-local images live directly in an `assets` directory beside `template.tsx`. A file is equivalent to an image value written in code:

| File | Equivalent value in code | Applies to |
| --- | --- | --- |
| `assets/<key>.<ext>` | the field's `defaultValue` | every variant |
| `assets/<key>.<variant>.<ext>` | `content.<variant>.<key>` | only that variant |

```text
src/templates/social-card/
├── assets/
│   ├── logo.svg
│   ├── hero.webp
│   └── hero.moon.webp
└── template.tsx
```

For an image field named `hero`, `assets/hero.webp` is the default for every variant and `assets/hero.moon.webp` applies only to the `moon` variant. `logo.svg` supplies the `logo` field for every variant.

## Asset discovery rules

FrameKit scans direct files in `assets`. Hidden entries are skipped. Supported image extensions are `.avif`, `.gif`, `.jpeg`, `.jpg`, `.png`, `.svg`, and `.webp`. Asset names must match `[A-Za-z0-9][A-Za-z0-9._-]*`, and two files cannot fill the same slot: `hero.png` and `hero.webp`, or `hero.moon.png` and `hero.moon.webp`, are rejected as duplicates.

The naming convention is `<fieldKey>.<ext>` or `<fieldKey>.<variant>.<ext>`, where the variant name matches `[A-Za-z0-9][A-Za-z0-9_-]*`. A variant file does not create a template variant; it applies only when `content` declares that variant. The convention only works for field keys without a dot; reference the file explicitly for any other key.

## Reference a file explicitly

`defaultValue` and `content` values can point at a template file with a template-relative `./assets/<file>` path. A file referenced this way can have any valid asset name:

```tsx
fields: {
  logo: field.image({ label: 'Logo', defaultValue: './assets/logo.svg' }),
  hero: field.image({ label: 'Hero image' })
},
content: {
  moon: { hero: './assets/hero-moon-night.webp' },
  fjord: {}
}
```

`framekit check` fails when a `./` reference does not start with `./assets/` or the file does not exist.

An image value is interpreted by its prefix:

| Value | Meaning |
| --- | --- |
| `./assets/logo.svg` | A template file. It is copied to the public output and validated by `framekit check`. |
| `/assets/logos/brand.svg` | A root-relative public path, such as a file under the project's `public/` directory. |
| `https://cdn.example.com/hero.png` | A remote URL. The render API accepts it only when its host is listed in `FRAMEKIT_ALLOWED_IMAGE_HOSTS`. |

## Public images

Files in `public` are not scanned into the template asset manifest. Reference them with a root-relative URL from a field default or content value:

```tsx
logo: field.image({
  label: 'Brand logo',
  defaultValue: '/assets/logos/brand.svg'
})
```

## Resolution order

Image values resolve with the same precedence as other fields. The first source that provides a value wins:

1. an edit from the current Studio session or from the render request `data`;
2. `content[variant][key]`;
3. the variant file `assets/<key>.<variant>.<ext>`;
4. the field's `defaultValue`;
5. the default file `assets/<key>.<ext>`;
6. otherwise, an empty string.

When both a code value and a file fill the same slot, the code value wins and `framekit check` warns about the conflict. Delete the code value to use the file, or delete the file. See [content and variants](/en/users/concepts/templates/content-and-variants) and [use image assets](/en/users/guides/use-image-assets).

## Generated manifest

The generator copies discovered template files to `public/framekit/templates/<slug>/` and creates a `TemplateAssetManifest` with this shape:

```ts
{
  common: {
    logo: '/framekit/templates/social-card/logo.svg',
    hero: '/framekit/templates/social-card/hero.webp'
  },
  variants: {
    moon: {
      hero: '/framekit/templates/social-card/hero.moon.webp'
    }
  },
  files: {
    'assets/logo.svg': '/framekit/templates/social-card/logo.svg',
    'assets/hero.webp': '/framekit/templates/social-card/hero.webp',
    'assets/hero.moon.webp': '/framekit/templates/social-card/hero.moon.webp'
  }
}
```

`common` maps default files by field key, `variants` maps variant files by variant and field key, and `files` maps every template asset path to its public URL. The generated URL is `/framekit/templates/<slug>/<file>`. Render code does not need the manifest: each image field in `data` already holds the URL resolved for the selected variant. The `assets` render prop is deprecated.

## Deprecated layout

The 1.x layout, `assets/common/<key>.<ext>` for every variant and `assets/<variant>/<key>.<ext>` for one variant, still works, but `framekit check` warns about each file. Run `framekit migrate-assets` to rename `common/hero.png` to `hero.png` and `moon/hero.webp` to `hero.moon.webp`. The command removes emptied folders and moves nothing if any destination already exists.

The `scope` option of `field.image` is deprecated as well. It is still honored: `scope: 'common'` ignores variant files. Name the file `<key>.<ext>` for every variant or `<key>.<variant>.<ext>` for one variant instead. See the [1.1 to 2.0 migration guide](/en/users/migrations/v11-to-v20).
