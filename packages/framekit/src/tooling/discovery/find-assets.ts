import { readdir } from 'node:fs/promises'
import path from 'node:path'

import type { TemplateAssetManifest } from '@/types'

export const imageExtensions = new Set(['.avif', '.gif', '.jpeg', '.jpg', '.png', '.svg', '.webp'])
const assetNamePattern = /^[A-Za-z0-9][A-Za-z0-9._-]*$/
export const variantNamePattern = /^[A-Za-z0-9][A-Za-z0-9_-]*$/
export const legacyCommonDirectory = 'common'

export interface DiscoveredAsset {
  sourcePath: string
  /** Path inside the template's `assets` directory, using `/` separators. */
  relativePath: string
  publicPath: string
  /** Field key the file supplies by naming convention; undefined when the name has no convention meaning. */
  key?: string
  /** Variant the file applies to; undefined when it applies to every variant. */
  variant?: string
  /** True for the deprecated `assets/common/` and `assets/<variant>/` layout. */
  legacy: boolean
}

export interface DiscoveredTemplateAssets {
  manifest: TemplateAssetManifest
  files: DiscoveredAsset[]
}

function emptyAssets (): DiscoveredTemplateAssets {
  return { manifest: { common: {}, variants: {}, files: {} }, files: [] }
}

function publicPathFor (slug: string, relativePath: string): string {
  const encodedSlug = slug.split('/').map(encodeURIComponent).join('/')
  const encodedPath = relativePath.split('/').map(encodeURIComponent).join('/')
  return `/framekit/templates/${encodedSlug}/${encodedPath}`
}

/** Splits `hero.webp` into `{ key: 'hero' }` and `hero.en.webp` into `{ key: 'hero', variant: 'en' }`. */
export function parseAssetName (name: string): { key?: string; variant?: string } {
  const stem = name.slice(0, -path.extname(name).length)
  const dot = stem.indexOf('.')
  if (dot === -1) return { key: stem }

  const key = stem.slice(0, dot)
  const variant = stem.slice(dot + 1)
  return variantNamePattern.test(variant) ? { key, variant } : {}
}

async function readImageFiles (directory: string): Promise<string[]> {
  const names: string[] = []
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue
    if (!entry.isFile()) {
      throw new Error(`Los assets no pueden tener subcarpetas: ${path.join(directory, entry.name)}`)
    }
    if (!assetNamePattern.test(entry.name)) {
      throw new Error(`Nombre de asset inválido '${entry.name}' en: ${path.join(directory, entry.name)}`)
    }
    if (imageExtensions.has(path.extname(entry.name).toLowerCase())) names.push(entry.name)
  }
  return names.sort((left, right) => left.localeCompare(right))
}

export async function findTemplateAssets (
  templateDirectory: string,
  slug: string
): Promise<DiscoveredTemplateAssets> {
  const assetsDirectory = path.join(templateDirectory, 'assets')
  let entries

  try {
    entries = await readdir(assetsDirectory, { withFileTypes: true })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return emptyAssets()
    throw error
  }

  const result = emptyAssets()
  const slots = new Map<string, string>()

  function add (relativePath: string, key: string | undefined, variant: string | undefined, legacy: boolean): void {
    const asset: DiscoveredAsset = {
      sourcePath: path.join(assetsDirectory, ...relativePath.split('/')),
      relativePath,
      publicPath: publicPathFor(slug, relativePath),
      ...(key === undefined ? {} : { key }),
      ...(variant === undefined ? {} : { variant }),
      legacy
    }
    result.files.push(asset)
    result.manifest.files![`assets/${relativePath}`] = asset.publicPath
    if (key === undefined || key === '') return

    const slot = `${variant ?? ''}\0${key}`
    const existing = slots.get(slot)
    if (existing !== undefined) {
      const target = variant === undefined ? `'${key}'` : `'${key}' (variante '${variant}')`
      throw new Error(`Assets duplicados para ${target}: assets/${existing} y assets/${relativePath}`)
    }
    slots.set(slot, relativePath)

    if (variant === undefined) {
      result.manifest.common[key] = asset.publicPath
    } else {
      result.manifest.variants[variant] ??= {}
      result.manifest.variants[variant][key] = asset.publicPath
    }
  }

  const directories: string[] = []
  const rootFiles: string[] = []
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue
    if (entry.isDirectory()) {
      if (entry.name !== legacyCommonDirectory && !variantNamePattern.test(entry.name)) {
        throw new Error(`Nombre de variante inválido '${entry.name}' en: ${path.join(assetsDirectory, entry.name)}`)
      }
      directories.push(entry.name)
    } else if (entry.isFile()) {
      if (!assetNamePattern.test(entry.name)) {
        throw new Error(`Nombre de asset inválido '${entry.name}' en: ${path.join(assetsDirectory, entry.name)}`)
      }
      if (imageExtensions.has(path.extname(entry.name).toLowerCase())) rootFiles.push(entry.name)
    }
  }

  for (const name of rootFiles.sort((left, right) => left.localeCompare(right))) {
    const { key, variant } = parseAssetName(name)
    add(name, key, variant, false)
  }

  // Deprecated layout: assets/common/<key>.<ext> and assets/<variant>/<key>.<ext>.
  for (const directory of directories.sort((left, right) => left.localeCompare(right))) {
    for (const name of await readImageFiles(path.join(assetsDirectory, directory))) {
      const key = name.slice(0, -path.extname(name).length)
      add(`${directory}/${name}`, key, directory === legacyCommonDirectory ? undefined : directory, true)
    }
  }

  return result
}
