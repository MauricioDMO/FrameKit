import { describe, expect, it } from 'vitest'

import { describeTemplate } from '@/mcp/describe-template'
import { cardDefinition, createCardEntry } from './fixtures'

const entry = createCardEntry({
  common: {},
  variants: { es: { photo: '/framekit/templates/social/card/photo.png' } }
})

function fieldsByKey (variant?: string) {
  const description = describeTemplate(entry, cardDefinition, variant)
  return {
    description,
    fields: Object.fromEntries(description.fields.map((field) => [field.key, field]))
  }
}

describe('describeTemplate', () => {
  it('reports required, input-required, and default semantics per field kind', () => {
    const { description, fields } = fieldsByKey()

    expect(description.variant).toBe('en')
    expect(fields.headline).toMatchObject({ required: true, inputRequired: true, hasDefault: false, value: '' })
    expect(fields.subtitle).toMatchObject({ required: false, inputRequired: false })
    expect(fields.accent).toMatchObject({ required: true, inputRequired: false, hasDefault: true, defaultValue: '#112233' })
    expect(fields.photo).toMatchObject({ required: true, inputRequired: true, source: 'none' })
    expect(fields.photo).not.toHaveProperty('scope')
    expect(fields.count).toMatchObject({ required: false, inputRequired: false, defaultValue: 1, min: 0, max: 10, step: 1 })
    expect(fields.layout).toMatchObject({ required: false, inputRequired: false, defaultValue: 'left' })
    expect(fields.showBadge).toMatchObject({ required: false, hasDefault: true, defaultValue: false, value: false })
    expect(description.dataSchema).toMatchObject({ required: ['headline', 'photo'], additionalProperties: false })
    expect(Object.keys(description.example.data).sort()).toEqual(['headline', 'photo'])
  })

  it('treats fields filled by variant content or bundled assets as not input-required', () => {
    const { description, fields } = fieldsByKey('es')

    expect(fields.headline).toMatchObject({ required: true, inputRequired: false, value: 'Hola' })
    expect(fields.photo).toMatchObject({ required: true, inputRequired: false, value: '/framekit/templates/social/card/photo.png', source: 'variant-asset' })
    expect(description.dataSchema.required).toEqual([])
  })
})
