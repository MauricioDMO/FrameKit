import type { ImageFieldDescriptor, TemplateAssetManifest, TemplateBase } from '@/types'

/**
 * Where an image field's value came from, from highest to lowest precedence:
 * an edit, the variant's `content`, an `assets/<key>.<variant>.<ext>` file, the field's
 * `defaultValue`, and an `assets/<key>.<ext>` file.
 */
export type ImageValueSource = 'edit' | 'content' | 'variant-asset' | 'default' | 'default-asset' | 'none'

export interface ResolvedImage {
  value: string
  source: ImageValueSource
  /** Template-relative file path, such as `assets/hero.en.webp`, when the value is a template asset. */
  path?: string
}

const templateFilePrefix = './'

/** Turns a template-relative reference such as `./assets/logo.svg` into its public URL. */
export function resolveAssetReference (value: string, assets: TemplateAssetManifest): string {
  if (!value.startsWith(templateFilePrefix)) return value
  return assets.files?.[value.slice(templateFilePrefix.length)] ?? value
}

function assetPathFor (url: string, assets: TemplateAssetManifest): string | undefined {
  for (const [path, candidate] of Object.entries(assets.files ?? {})) {
    if (candidate === url) return path
  }
}

function fromValue (value: string, source: ImageValueSource, assets: TemplateAssetManifest): ResolvedImage {
  const resolved = resolveAssetReference(value, assets)
  const path = value.startsWith(templateFilePrefix) ? value.slice(templateFilePrefix.length) : assetPathFor(resolved, assets)
  return path === undefined ? { value: resolved, source } : { value: resolved, source, path }
}

export function resolveImageValue (
  definition: TemplateBase,
  key: string,
  variant: string,
  edits: Readonly<Record<string, unknown>>,
  assets: TemplateAssetManifest
): ResolvedImage {
  const field = definition.fields[key] as ImageFieldDescriptor
  const edit = edits[key]
  if (typeof edit === 'string') return fromValue(edit, 'edit', assets)

  const content = definition.content[variant]?.[key]
  if (typeof content === 'string') return fromValue(content, 'content', assets)

  const variantAsset = field.scope === 'common' ? undefined : assets.variants[variant]?.[key]
  if (variantAsset) return fromValue(variantAsset, 'variant-asset', assets)

  if (field.defaultValue) return fromValue(field.defaultValue, 'default', assets)

  const defaultAsset = assets.common[key]
  if (defaultAsset) return fromValue(defaultAsset, 'default-asset', assets)

  return { value: '', source: 'none' }
}
