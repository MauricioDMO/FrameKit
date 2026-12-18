import { defineTemplate, field } from '@mauriciodmo/framekit'

defineTemplate({
  meta: { title: 'Static template' },
  width: 1080,
  height: 1080,
  fields: { title: field.text({ label: 'Title' }) },
  content: { en: { title: 'Test' } },
  variants: { default: 'en' },
  renderMode: 'static',
  render: () => null
})

defineTemplate({
  meta: { title: 'Invalid template' },
  width: 1080,
  height: 1080,
  fields: { title: field.text({ label: 'Title' }) },
  content: { en: { title: 'Test' } },
  variants: { default: 'en' },
  // @ts-expect-error renderMode is either 'static' or 'dynamic'
  renderMode: 'server',
  render: () => null
})
