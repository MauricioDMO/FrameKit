// @vitest-environment node

import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { findTemplateAssets } from '@/tooling/discovery/find-assets'

async function withTempDirectory<T> (prefix: string, callback: (root: string) => Promise<T>): Promise<T> {
  const root = await mkdtemp(path.join(os.tmpdir(), prefix))
  try {
    return await callback(root)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}

describe('findTemplateAssets', () => {
  it('returns empty assets when the template has no assets', () => withTempDirectory('framekit-assets-', async (root) => {
    await expect(findTemplateAssets(root, 'empty/template')).resolves.toEqual({
      manifest: { common: {}, variants: {}, files: {} },
      files: []
    })
  }))

  it('allows distinct keys named after inherited object properties', () => withTempDirectory('framekit-assets-', async (root) => {
    await mkdir(path.join(root, 'assets', 'common'), { recursive: true })
    await writeFile(path.join(root, 'assets', 'common', 'constructor.png'), 'png')
    await writeFile(path.join(root, 'assets', 'common', 'toString.webp'), 'webp')

    await expect(findTemplateAssets(root, 'brand/logo')).resolves.toMatchObject({
      manifest: {
        common: {
          constructor: '/framekit/templates/brand/logo/common/constructor.png',
          toString: '/framekit/templates/brand/logo/common/toString.webp'
        },
        variants: {}
      }
    })
  }))

  it('maps flat default and variant files plus the legacy layout to stable public URLs', () => withTempDirectory('framekit-assets-', async (root) => {
    await mkdir(path.join(root, 'assets', 'common'), { recursive: true })
    await mkdir(path.join(root, 'assets', 'es'), { recursive: true })
    await writeFile(path.join(root, 'assets', 'hero.webp'), 'image')
    await writeFile(path.join(root, 'assets', 'hero.en.webp'), 'image')
    await writeFile(path.join(root, 'assets', 'brand.final.v2.png'), 'image')
    await writeFile(path.join(root, 'assets', 'common', 'background.svg'), '<svg />')
    await writeFile(path.join(root, 'assets', 'es', 'hero.webp'), 'image')
    await writeFile(path.join(root, 'assets', 'common', '.gitkeep'), '')

    const base = '/framekit/templates/social/post'
    await expect(findTemplateAssets(root, 'social/post')).resolves.toEqual({
      manifest: {
        common: { hero: `${base}/hero.webp`, background: `${base}/common/background.svg` },
        variants: { en: { hero: `${base}/hero.en.webp` }, es: { hero: `${base}/es/hero.webp` } },
        files: {
          'assets/brand.final.v2.png': `${base}/brand.final.v2.png`,
          'assets/hero.en.webp': `${base}/hero.en.webp`,
          'assets/hero.webp': `${base}/hero.webp`,
          'assets/common/background.svg': `${base}/common/background.svg`,
          'assets/es/hero.webp': `${base}/es/hero.webp`
        }
      },
      files: [
        { sourcePath: path.join(root, 'assets', 'brand.final.v2.png'), relativePath: 'brand.final.v2.png', publicPath: `${base}/brand.final.v2.png`, legacy: false },
        { sourcePath: path.join(root, 'assets', 'hero.en.webp'), relativePath: 'hero.en.webp', publicPath: `${base}/hero.en.webp`, key: 'hero', variant: 'en', legacy: false },
        { sourcePath: path.join(root, 'assets', 'hero.webp'), relativePath: 'hero.webp', publicPath: `${base}/hero.webp`, key: 'hero', legacy: false },
        { sourcePath: path.join(root, 'assets', 'common', 'background.svg'), relativePath: 'common/background.svg', publicPath: `${base}/common/background.svg`, key: 'background', legacy: true },
        { sourcePath: path.join(root, 'assets', 'es', 'hero.webp'), relativePath: 'es/hero.webp', publicPath: `${base}/es/hero.webp`, key: 'hero', variant: 'es', legacy: true }
      ]
    })
  }))

  it.each([
    [['hero.webp', 'common/hero.png'], "Assets duplicados para 'hero': assets/hero.webp y assets/common/hero.png"],
    [['hero.en.png', 'en/hero.webp'], "Assets duplicados para 'hero' (variante 'en'): assets/hero.en.png y assets/en/hero.webp"]
  ])('rejects a flat and a legacy file for the same slot: %j', (files, error) => withTempDirectory('framekit-assets-', async (root) => {
    for (const file of files) {
      await mkdir(path.dirname(path.join(root, 'assets', file)), { recursive: true })
      await writeFile(path.join(root, 'assets', file), 'image')
    }

    await expect(findTemplateAssets(root, 'brand/logo')).rejects.toThrow(error)
  }))

  it('rejects two extensions for the same asset key', () => withTempDirectory('framekit-assets-', async (root) => {
    await mkdir(path.join(root, 'assets', 'common'), { recursive: true })
    await writeFile(path.join(root, 'assets', 'common', 'logo.png'), 'png')
    await writeFile(path.join(root, 'assets', 'common', 'logo.webp'), 'webp')

    await expect(findTemplateAssets(root, 'brand/logo')).rejects.toThrow("Assets duplicados para 'logo'")
  }))

  it('ignores unsupported extensions and accepts uppercase image extensions', () => withTempDirectory('framekit-assets-', async (root) => {
    await mkdir(path.join(root, 'assets', 'common'), { recursive: true })
    await writeFile(path.join(root, 'assets', 'common', 'notes.txt'), 'text')
    await writeFile(path.join(root, 'assets', 'common', 'hero.PNG'), 'png')

    await expect(findTemplateAssets(root, 'brand/logo')).resolves.toMatchObject({
      manifest: {
        common: { hero: '/framekit/templates/brand/logo/common/hero.PNG' },
        variants: {}
      },
      files: [{ relativePath: 'common/hero.PNG' }]
    })
  }))

  it('rejects invalid asset names', () => withTempDirectory('framekit-assets-', async (root) => {
    await mkdir(path.join(root, 'assets', 'common'), { recursive: true })
    await writeFile(path.join(root, 'assets', 'common', 'bad name.png'), 'png')

    await expect(findTemplateAssets(root, 'brand/logo')).rejects.toThrow("Nombre de asset inválido 'bad name.png'")
  }))

  it('rejects invalid variant names', () => withTempDirectory('framekit-assets-', async (root) => {
    await mkdir(path.join(root, 'assets', 'dark.mode'), { recursive: true })

    await expect(findTemplateAssets(root, 'brand/logo')).rejects.toThrow("Nombre de variante inválido 'dark.mode'")
  }))

  it('rejects asset subfolders', () => withTempDirectory('framekit-assets-', async (root) => {
    await mkdir(path.join(root, 'assets', 'common', 'icons'), { recursive: true })

    await expect(findTemplateAssets(root, 'brand/logo')).rejects.toThrow('Los assets no pueden tener subcarpetas')
  }))

  it('returns variants and files in deterministic order', () => withTempDirectory('framekit-assets-', async (root) => {
    await mkdir(path.join(root, 'assets', 'zeta'), { recursive: true })
    await mkdir(path.join(root, 'assets', 'alpha'), { recursive: true })
    await writeFile(path.join(root, 'assets', 'zeta', 'z.png'), 'png')
    await writeFile(path.join(root, 'assets', 'zeta', 'a.png'), 'png')
    await writeFile(path.join(root, 'assets', 'alpha', 'z.png'), 'png')
    await writeFile(path.join(root, 'assets', 'alpha', 'a.png'), 'png')

    const result = await findTemplateAssets(root, 'brand/logo')

    expect(Object.keys(result.manifest.variants)).toEqual(['alpha', 'zeta'])
    expect(Object.keys(result.manifest.variants.alpha)).toEqual(['a', 'z'])
    expect(Object.keys(result.manifest.variants.zeta)).toEqual(['a', 'z'])
    expect(result.files.map((file) => file.relativePath)).toEqual(['alpha/a.png', 'alpha/z.png', 'zeta/a.png', 'zeta/z.png'])
  }))
})
