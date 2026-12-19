import { field } from '@mauriciodmo/framekit'

field.image({ label: 'Hero', required: false, defaultValue: './assets/hero.webp' })

field.image({
  label: 'Hero',
  // @ts-expect-error image fields no longer accept placeholder
  placeholder: 'Upload a hero image'
})
