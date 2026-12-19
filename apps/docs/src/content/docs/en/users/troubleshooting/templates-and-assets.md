---
title: Troubleshoot templates and assets
description: Diagnose template discovery, definition, and image-asset problems.
sidebar:
  order: 3
---

## No templates are found

**Symptom:** Generation reports that no templates were found, or Studio has an empty template catalog.

**Probable cause:** `src/templates/` is missing, empty, or contains no directory with a `template.tsx` file.

**Check:** Confirm that `src/templates/` exists and contains at least one template directory with a default-exporting `template.tsx`.

**Fix:** Add a valid template under `src/templates/`, then run:

```bash
pnpm framekit check
pnpm framekit generate
```

See [Create your first template](/en/users/getting-started/first-template) and the [template reference](/en/users/reference/template).

## Generation reports an invalid path segment

**Symptom:** Generation reports an invalid template or brand directory segment.

**Probable cause:** A reachable directory name is not lowercase kebab-case. Valid segments contain lowercase letters, numbers, and single hyphens between them. Directories beginning with `.` or `_` are ignored.

**Check:** Inspect every reachable directory under `src/templates/` or `src/brand/`.

**Fix:** Rename the offending directory, for example `Hero-Section` to `hero-section`, and run `pnpm framekit generate` again.

## Template validation fails

**Symptom:** `pnpm framekit check` or `pnpm framekit build` reports a template definition or content error.

**Probable cause:** The definition, field values, variant keys, or resolved content does not satisfy the template contract.

**Check:** Run `pnpm framekit check` and use the reported template path and rule to identify the invalid value.

**Fix:** Correct the source definition or content variant, then run `pnpm framekit check` followed by `pnpm framekit generate` when the discovered files changed. Use [Template fields](/en/users/concepts/templates/fields) and [Content and variants](/en/users/concepts/templates/content-and-variants).

## A template asset is missing or unchanged

**Symptom:** An image field cannot display an asset, or Studio still shows an earlier file.

**Probable cause:** The file is not directly in `assets/`, its name does not match an image field key or a declared variant, it has an unsupported filename or extension, a code value in `content` or `defaultValue` takes precedence over it, or generated output was not refreshed.

**Check:** Run `pnpm framekit check` and read its `advertencia:` lines for the template. Name the file `assets/<key>.<ext>` for every variant or `assets/<key>.<variant>.<ext>` for one variant, or reference it from code with `./assets/<file>`. Asset filenames must start with a letter or number and may contain letters, numbers, `.`, `_`, or `-`; supported discovered image extensions are `.avif`, `.gif`, `.jpeg`, `.jpg`, `.png`, `.svg`, and `.webp`. In Studio, the image field's **Source** shows which value is in use.

**Fix:** Move or rename the source file, or remove the code value that overrides it, then run:

```bash
pnpm framekit generate
```

Do not edit `src/generated/framekit/` or `public/framekit/`. See [Use image assets](/en/users/guides/use-image-assets).

## An asset directory reports duplicates or subfolders

**Symptom:** Generation reports duplicate assets or says that assets cannot have subfolders.

**Probable cause:** Two image files fill the same slot, such as `hero.png` and `hero.webp`, or `hero.en.png` and `assets/en/hero.webp` in the deprecated layout; or an asset was placed in a nested directory.

**Check:** Compare filenames after removing their extensions. Generation names both conflicting files.

**Fix:** Keep one file per slot directly inside `assets/`, delete or rename the duplicate, and run `pnpm framekit generate` again.

## `framekit check` reports image asset errors or warnings

**Symptom:** `pnpm framekit check` prints lines such as `src/templates/social-card/template.tsx: fields.logo.defaultValue: './assets/logo.svg' no existe` or `... advertencia: assets/common/logo.svg usa la estructura obsoleta`.

**Probable cause:** An image value references a missing file or a path outside `./assets/`, or the template still uses the deprecated asset layout, deprecated `scope`, a misnamed file, or both a code value and a file for the same image.

**Check:** Read the template path and the field, file, or code location in each line. Errors fail the check; lines with `advertencia:` are warnings.

**Fix:**

- For a missing reference, add the file or correct the `./assets/<file>` path.
- For the deprecated layout, run `pnpm framekit migrate-assets`.
- For `scope`, remove it and name the file `<key>.<ext>` or `<key>.<variant>.<ext>`.
- For a file that matches no image field, rename it after the suggested field key or reference it from code.
- For a conflict such as `content.en.hero y assets/hero.en.webp definen la misma imagen`, delete the code value to use the file, or delete the file.

See [Template assets](/en/users/concepts/templates/assets) and the [1.1 to 2.0 migration guide](/en/users/migrations/v11-to-v20).
