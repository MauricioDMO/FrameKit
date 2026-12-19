import { describe, expect, it } from 'vitest'

import { diagnoseTemplateAssets, migratedAssetPath, type TemplateAssetUsage } from '@/tooling/cli/asset-diagnostics'
import type { DiscoveredAsset } from '@/tooling/discovery/find-assets'

function asset (relativePath: string, key?: string, variant?: string, legacy = false): DiscoveredAsset {
  return {
    sourcePath: `/template/assets/${relativePath}`,
    relativePath,
    publicPath: `/framekit/templates/demo/${relativePath}`,
    ...(key === undefined ? {} : { key }),
    ...(variant === undefined ? {} : { variant }),
    legacy
  }
}

function usage (fields: TemplateAssetUsage['fields'], content: TemplateAssetUsage['content'] = {}): TemplateAssetUsage {
  return { fields, variants: ['en', 'es'], content }
}

const warning = (text: string) => ({ level: 'warning', message: expect.stringContaining(text) })

describe('diagnoseTemplateAssets', () => {
  it('reports ./ references outside assets or to missing files as errors and accepts referenced files', () => {
    const diagnostics = diagnoseTemplateAssets(usage(
      { hero: { kind: 'image', defaultValue: './images/hero.png' }, logo: { kind: 'image' }, badge: { kind: 'image' } },
      { en: { logo: './assets/missing.svg', badge: './assets/badge-final.svg' } }
    ), [asset('badge-final.svg')])

    expect(diagnostics).toEqual([
      { level: 'error', message: "fields.hero.defaultValue: './images/hero.png' debe apuntar a un archivo dentro de ./assets/" },
      { level: 'error', message: "content.en.logo: './assets/missing.svg' no existe" }
    ])
  })

  it('warns about deprecated scope and legacy files with their new names', () => {
    expect(migratedAssetPath({ relativePath: 'common/hero.png' })).toBe('hero.png')
    expect(migratedAssetPath({ relativePath: 'en/hero.webp' })).toBe('hero.en.webp')

    expect(diagnoseTemplateAssets(usage({ hero: { kind: 'image', scope: 'variant' } }), [
      asset('common/hero.png', 'hero', undefined, true),
      asset('en/hero.webp', 'hero', 'en', true)
    ])).toEqual([
      warning('fields.hero.scope está obsoleto'),
      warning('assets/common/hero.png usa la estructura obsoleta; renómbralo a assets/hero.png'),
      warning('assets/en/hero.webp usa la estructura obsoleta; renómbralo a assets/hero.en.webp')
    ])
  })

  it('warns about files no field or variant can use', () => {
    expect(diagnoseTemplateAssets(usage({
      heroImage: { kind: 'image' },
      title: { kind: 'text' },
      background: { kind: 'image', scope: 'common' }
    }), [
      asset('notes.draft.v2.png'),
      asset('heroimage.png', 'heroimage'),
      asset('title.png', 'title'),
      asset('heroImage.fr.png', 'heroImage', 'fr'),
      asset('background.en.png', 'background', 'en')
    ])).toEqual([
      warning('fields.background.scope está obsoleto'),
      warning('assets/notes.draft.v2.png no sigue la convención'),
      warning("assets/heroimage.png: no hay ningún campo de imagen 'heroimage'. ¿Quisiste decir 'heroImage'?"),
      warning("assets/title.png: 'title' no es un campo de imagen"),
      warning("assets/heroImage.fr.png: la variante 'fr' no existe"),
      warning("assets/background.en.png: 'background' tiene scope 'common'")
    ])
  })

  it('warns when content or defaultValue shadows a matching file unless they point at that file', () => {
    const files = [asset('hero.png', 'hero'), asset('hero.en.png', 'hero', 'en'), asset('logo.png', 'logo'), asset('logo.es.png', 'logo', 'es')]

    expect(diagnoseTemplateAssets(usage(
      { hero: { kind: 'image', defaultValue: '/assets/hero.png' }, logo: { kind: 'image', defaultValue: './assets/logo.png' } },
      { en: { hero: 'https://example.com/hero.png' }, es: { logo: './assets/logo.es.png' } }
    ), files)).toEqual([
      warning('fields.hero.defaultValue y assets/hero.png definen la misma imagen'),
      warning('content.en.hero y assets/hero.en.png definen la misma imagen')
    ])
  })
})
