import { describe, expect, it } from 'vitest'

import { resolveAssetReference, resolveImageValue } from '@/core/template-data/resolve-image'
import { defineTemplate, field } from '@/index'
import type { TemplateAssetManifest } from '@/types'

const assets: TemplateAssetManifest = {
  common: { hero: '/framekit/templates/demo/hero.png' },
  variants: { en: { hero: '/framekit/templates/demo/hero.en.webp' } },
  files: {
    'assets/hero.png': '/framekit/templates/demo/hero.png',
    'assets/hero.en.webp': '/framekit/templates/demo/hero.en.webp',
    'assets/logo.svg': '/framekit/templates/demo/logo.svg'
  }
}

function heroTemplate (options: { defaultValue?: string, content?: string, scope?: 'common' | 'variant' } = {}) {
  return defineTemplate({
    meta: { title: 'Image precedence' },
    width: 100,
    height: 100,
    fields: {
      hero: field.image({ label: 'Hero', defaultValue: options.defaultValue, scope: options.scope })
    },
    content: { en: options.content === undefined ? {} : { hero: options.content }, es: {} },
    variants: { default: 'en' },
    render: () => null
  })
}

describe('resolveImageValue', () => {
  it('prefers edit, content, variant asset, default, then default asset', () => {
    const withContent = heroTemplate({ defaultValue: '/default.svg', content: '/content.svg' })
    const withDefault = heroTemplate({ defaultValue: '/default.svg' })

    expect(resolveImageValue(withContent, 'hero', 'en', { hero: '/edit.svg' }, assets)).toEqual({ value: '/edit.svg', source: 'edit' })
    expect(resolveImageValue(withContent, 'hero', 'en', {}, assets)).toEqual({ value: '/content.svg', source: 'content' })
    expect(resolveImageValue(withDefault, 'hero', 'en', {}, assets)).toEqual({
      value: '/framekit/templates/demo/hero.en.webp',
      source: 'variant-asset',
      path: 'assets/hero.en.webp'
    })
    expect(resolveImageValue(withDefault, 'hero', 'es', {}, assets)).toEqual({ value: '/default.svg', source: 'default' })
    expect(resolveImageValue(heroTemplate(), 'hero', 'es', {}, assets)).toEqual({
      value: '/framekit/templates/demo/hero.png',
      source: 'default-asset',
      path: 'assets/hero.png'
    })
    expect(resolveImageValue(heroTemplate(), 'hero', 'es', {}, { common: {}, variants: {} })).toEqual({ value: '', source: 'none' })
  })

  it('keeps an explicit empty edit as a removal instead of falling back', () => {
    expect(resolveImageValue(heroTemplate({ content: '/content.svg' }), 'hero', 'en', { hero: '' }, assets)).toEqual({ value: '', source: 'edit' })
  })

  it('ignores variant asset files for deprecated common-scoped fields', () => {
    expect(resolveImageValue(heroTemplate({ scope: 'common' }), 'hero', 'en', {}, assets)).toMatchObject({
      value: '/framekit/templates/demo/hero.png',
      source: 'default-asset'
    })
  })

  it('resolves ./assets references to public URLs and reports their template path', () => {
    expect(resolveImageValue(heroTemplate({ content: './assets/logo.svg' }), 'hero', 'en', {}, assets)).toEqual({
      value: '/framekit/templates/demo/logo.svg',
      source: 'content',
      path: 'assets/logo.svg'
    })
    expect(resolveAssetReference('./assets/missing.svg', assets)).toBe('./assets/missing.svg')
    expect(resolveAssetReference('https://example.com/logo.svg', assets)).toBe('https://example.com/logo.svg')
  })
})
