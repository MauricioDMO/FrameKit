import { defineTemplate, field } from '@/index'
import type { TemplateAssetManifest, TemplateRegistryEntry } from '@/types'

export const cardDefinition = defineTemplate({
  meta: { title: 'MCP card', tags: ['social'] },
  width: 1200,
  height: 630,
  fields: {
    headline: field.text({ label: 'Headline', maxLength: 40 }),
    subtitle: field.text({ label: 'Subtitle', required: false }),
    accent: field.color({ label: 'Accent', defaultValue: '#112233' }),
    photo: field.image({ label: 'Photo' }),
    count: field.number({ label: 'Count', defaultValue: 1, min: 0, max: 10 }),
    layout: field.choice({
      label: 'Layout',
      defaultValue: 'left',
      options: [
        { value: 'left', label: 'Left' },
        { value: 'right', label: 'Right' }
      ]
    }),
    showBadge: field.boolean({ label: 'Show badge' })
  },
  content: {
    en: {},
    es: { headline: 'Hola' }
  },
  variants: { default: 'en' },
  render: () => null
})

export function createCardEntry (assets: TemplateAssetManifest = { common: {}, variants: {} }): TemplateRegistryEntry {
  return {
    slug: 'social/card',
    segments: ['social', 'card'],
    meta: cardDefinition.meta,
    width: cardDefinition.width,
    height: cardDefinition.height,
    variants: cardDefinition.variants,
    variantKeys: ['en', 'es'],
    assets,
    load: async () => ({ default: cardDefinition })
  }
}
