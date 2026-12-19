import { afterEach, describe, expect, it, vi } from 'vitest'

import { validateTemplateRequestData } from '@/mcp/validate-template-data'
import { cardDefinition, createCardEntry } from './fixtures'

const allowedImageHosts = new Set(['images.example.com'])
const pixel = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='

function validate (data: Record<string, unknown>) {
  return validateTemplateRequestData({ entry: createCardEntry(), definition: cardDefinition, variant: 'en', data, allowedImageHosts })
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('validateTemplateRequestData', () => {
  it('reports each invalid field without fetching remote images', () => {
    const fetch = vi.spyOn(globalThis, 'fetch')

    const result = validate({
      headline: 'x'.repeat(41),
      count: '3',
      photo: 'https://evil.example.net/photo.png',
      extra: true
    })

    expect(result.valid).toBe(false)
    expect(!result.valid && result.fields).toMatchObject({
      headline: { code: 'text_too_long', maxLength: 40 },
      count: { code: 'invalid_type', expected: 'number' },
      photo: { code: 'image_host_not_allowed' },
      extra: { code: 'unknown_field' }
    })
    expect(fetch).not.toHaveBeenCalled()
  })

  it('accepts a valid payload and abbreviates data URL images', () => {
    const result = validate({ headline: 'Launch', photo: pixel, count: 3 })

    expect(result.valid).toBe(true)
    expect(result.valid && result.data).toMatchObject({ headline: 'Launch', count: 3, accent: '#112233' })
    expect(result.valid && result.data.photo).toMatch(/^data:image\/png;base64,… \(\d+ base64 characters\)$/)
    expect(result.valid && result.imageSources).toEqual({ photo: 'edit' })
  })

  it('treats an empty image as a removal that still has to satisfy required validation', () => {
    const entry = createCardEntry({ common: {}, variants: { es: { photo: '/framekit/templates/social/card/photo.png' } } })
    const result = validateTemplateRequestData({ entry, definition: cardDefinition, variant: 'es', data: { photo: '' }, allowedImageHosts })

    expect(result).toEqual({ valid: false, variant: 'es', fields: { photo: { code: 'required' } } })
  })
})
