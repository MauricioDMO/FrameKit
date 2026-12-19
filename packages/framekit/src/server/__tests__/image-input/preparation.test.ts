import { afterEach, describe, expect, it, vi } from 'vitest'

import { defineTemplate, field, resolveTemplateData } from '@/index'
import { prepareRenderInputs as facadePrepareRenderInputs } from '@/server'
import { prepareRenderInputs, type RenderInputImages } from '@/server/image-input/index'

import { assets, definition, expectCode, pngBytes, pngDataUrl, prepare } from './fixtures'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('prepareRenderInputs', () => {
  it('preserves template file references for image resolution', async () => {
    const template = defineTemplate({
      meta: { title: 'Template asset' },
      width: 100,
      height: 100,
      fields: { image: field.image({ label: 'Image', defaultValue: './assets/hero.svg' }) },
      content: { en: {} },
      variants: { default: 'en' },
      render: () => null
    })
    const result = await prepareRenderInputs({
      definition: template,
      variant: 'en',
      assets: { common: {}, variants: {}, files: { 'assets/hero.svg': '/framekit/templates/example/hero.svg' } },
      allowedImageHosts: new Set()
    })

    expect(result.edits).toEqual({})
    expect(resolveTemplateData(template, 'en', {}, result.assets).image).toBe('/framekit/templates/example/hero.svg')
  })

  it('is the only preparation boundary exposed by the server facade', () => {
    expect(facadePrepareRenderInputs).toBe(prepareRenderInputs)
  })

  it('passes image inputs as edits and mirrors them into the deprecated assets without mutating inputs', async () => {
    const inputAssets = assets()
    const inputData = {
      commonImage: pngDataUrl,
      variantImage: '/assets/edited-variant.png',
      title: 'Edited title'
    }

    const result = await prepareRenderInputs({
      definition,
      variant: 'en',
      data: inputData,
      assets: inputAssets,
      allowedImageHosts: new Set()
    })

    expect(result.edits).toEqual({ commonImage: pngDataUrl, variantImage: '/assets/edited-variant.png', title: 'Edited title' })
    expect(result.assets.common).toEqual({ commonImage: pngDataUrl })
    expect(result.assets.variants.en).toEqual({ variantImage: '/assets/edited-variant.png' })
    expect(result.assets.variants.es).toBe(inputAssets.variants.es)
    expect(result.assets.common).not.toBe(inputAssets.common)
    expect(result.assets.variants).not.toBe(inputAssets.variants)
    expect(result.assets.variants.en).not.toBe(inputAssets.variants.en)
    expect(inputAssets).toEqual(assets())
    expect(inputData).toEqual({
      commonImage: pngDataUrl,
      variantImage: '/assets/edited-variant.png',
      title: 'Edited title'
    })
  })

  it('stores raster inputs in the provided map and references them by distinct render-input paths', async () => {
    const inputImages: RenderInputImages = new Map()

    const result = await prepare({ commonImage: pngDataUrl, variantImage: pngDataUrl }, { inputImages })

    expect(result.assets.common.commonImage).toBe('/framekit/render-input/0')
    expect(result.assets.variants.en.variantImage).toBe('/framekit/render-input/1')
    expect([...inputImages.keys()]).toEqual(['/framekit/render-input/0', '/framekit/render-input/1'])
    expect(inputImages.get('/framekit/render-input/0')).toEqual({ mimeType: 'image/png', bytes: Buffer.from(pngBytes) })
  })

  it('treats omitted data as empty plain data and retains non-image values', async () => {
    await expect(prepare(undefined)).resolves.toEqual({
      edits: {},
      assets: assets()
    })

    await expect(prepare({ title: 12, count: 'not-a-number' })).resolves.toMatchObject({
      edits: { title: 12, count: 'not-a-number' }
    })
  })

  it.each([null, [], new Date(), 'data'])('rejects non-plain data: %s', async (data) => {
    await expectCode(prepare(data), 'invalid_template_data')
  })

  it('rejects unknown keys before fetching or changing the manifest', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const inputAssets = assets()

    await expectCode(prepare({ unknown: 'https://images.example.com/private?token=secret' }, {
      assets: inputAssets
    }), 'invalid_template_data')

    expect(fetchMock).not.toHaveBeenCalled()
    expect(inputAssets).toEqual(assets())
  })
})
