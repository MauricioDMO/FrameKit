import { resolveTemplateData } from '@/core/template-data/resolve-template-data'
import { resolveAssetReference, resolveImageValue, type ImageValueSource } from '@/core/template-data/resolve-image'
import type { FieldDescriptor, TemplateAssetManifest, TemplateDefinition, TemplateRegistryEntry } from '@/types'

type FieldValue = string | number | boolean

export interface TemplateVariantSummary {
  key: string
  label: string
  isDefault: boolean
}

export interface TemplateSummary {
  slug: string
  title: string
  description?: string
  tags: string[]
  width: number
  height: number
  defaultVariant: string
  variants: TemplateVariantSummary[]
}

export interface TemplateFieldDescription {
  key: string
  kind: FieldDescriptor['kind']
  label: string
  placeholder?: string
  /** Whether the resolved value must be non-empty for the template to render. */
  required: boolean
  /** Whether the caller must send this field for the selected variant: required and empty after defaults, content, and assets. */
  inputRequired: boolean
  hasDefault: boolean
  /** Field-level default declared by the template. */
  defaultValue?: FieldValue
  /** Value used for the selected variant when the field is omitted (variant content or asset file, then default or default file). */
  value: FieldValue
  minLength?: number
  maxLength?: number
  min?: number
  max?: number
  step?: number
  options?: { value: string; label: string }[]
  /** Deprecated image scope, present only when the template declares it. */
  scope?: 'common' | 'variant'
  /** For image fields, where `value` comes from when the field is omitted. */
  source?: ImageValueSource
}

export interface TemplateDescription extends TemplateSummary {
  marketingDescription?: string
  variant: string
  fields: TemplateFieldDescription[]
  dataSchema: Record<string, unknown>
  example: { template: string; variant: string; data: Record<string, FieldValue> }
}

const imageSourceDescription = 'Image source: a base64 data URL (PNG, JPEG, WebP, or GIF), an HTTPS URL on a host listed in FRAMEKIT_ALLOWED_IMAGE_HOSTS, or a root-relative /assets/ or /framekit/templates/ path.'

function variantLabel (entry: TemplateRegistryEntry, key: string): string {
  return entry.variants.labels?.[key] ?? key
}

export function summarizeTemplate (entry: TemplateRegistryEntry): TemplateSummary {
  return {
    slug: entry.slug,
    title: entry.meta.title,
    ...(entry.meta.description === undefined ? {} : { description: entry.meta.description }),
    tags: [...(entry.meta.tags ?? [])],
    width: entry.width,
    height: entry.height,
    defaultVariant: entry.variants.default,
    variants: entry.variantKeys.map((key) => ({
      key,
      label: variantLabel(entry, key),
      isDefault: key === entry.variants.default
    }))
  }
}

export function matchesTemplateFilter (summary: TemplateSummary, filter: { query?: string; tag?: string }): boolean {
  if (filter.tag !== undefined) {
    const tag = filter.tag.toLowerCase()
    if (!summary.tags.some((candidate) => candidate.toLowerCase() === tag)) return false
  }
  if (filter.query !== undefined && filter.query.trim() !== '') {
    const query = filter.query.trim().toLowerCase()
    const haystack = [summary.slug, summary.title, summary.description ?? '', ...summary.tags].join('\n').toLowerCase()
    if (!haystack.includes(query)) return false
  }
  return true
}

function isFieldRequired (field: FieldDescriptor): boolean {
  if (field.kind === 'text' || field.kind === 'color' || field.kind === 'image') return field.required !== false
  return false
}

function declaredDefault (field: FieldDescriptor, assets: TemplateAssetManifest): FieldValue | undefined {
  if (field.kind === 'boolean') return field.defaultValue ?? false
  if (field.kind === 'image' && field.defaultValue !== undefined) return resolveAssetReference(field.defaultValue, assets)
  return field.defaultValue
}

function describeField (key: string, field: FieldDescriptor, value: FieldValue, assets: TemplateAssetManifest): TemplateFieldDescription {
  const required = isFieldRequired(field)
  const defaultValue = declaredDefault(field, assets)
  const description: TemplateFieldDescription = {
    key,
    kind: field.kind,
    label: field.label,
    required,
    inputRequired: required && typeof value === 'string' && value.trim() === '',
    hasDefault: defaultValue !== undefined,
    ...(defaultValue === undefined ? {} : { defaultValue }),
    value
  }

  if ('placeholder' in field && field.placeholder !== undefined) description.placeholder = field.placeholder
  if (field.kind === 'text') {
    if (field.minLength !== undefined) description.minLength = field.minLength
    if (field.maxLength !== undefined) description.maxLength = field.maxLength
  }
  if (field.kind === 'number') {
    if (field.min !== undefined) description.min = field.min
    if (field.max !== undefined) description.max = field.max
    description.step = field.step ?? 1
  }
  if (field.kind === 'choice') description.options = field.options.map(({ value, label }) => ({ value, label }))
  if (field.kind === 'image' && field.scope !== undefined) description.scope = field.scope
  return description
}

function fieldSchema (field: FieldDescriptor, required: boolean, assets: TemplateAssetManifest): Record<string, unknown> {
  const base: Record<string, unknown> = { title: field.label }
  const defaultValue = declaredDefault(field, assets)
  if (defaultValue !== undefined) base.default = defaultValue

  switch (field.kind) {
    case 'text':
      return {
        ...base,
        type: 'string',
        ...(required && field.minLength !== undefined ? { minLength: field.minLength } : {}),
        ...(field.maxLength !== undefined ? { maxLength: field.maxLength } : {})
      }
    case 'color':
      return { ...base, type: 'string', pattern: required ? '^#[0-9A-Fa-f]{6}$' : '^(#[0-9A-Fa-f]{6})?$', description: 'Hex color such as #1A2B3C.' }
    case 'number':
      return {
        ...base,
        type: 'number',
        ...(field.min !== undefined ? { minimum: field.min } : {}),
        ...(field.max !== undefined ? { maximum: field.max } : {}),
        description: `Must be a multiple of ${field.step ?? 1} counted from ${field.min ?? 0}.`
      }
    case 'choice':
      return { ...base, type: 'string', enum: field.options.map((option) => option.value) }
    case 'boolean':
      return { ...base, type: 'boolean' }
    case 'image':
      return { ...base, type: 'string', description: imageSourceDescription }
  }
}

function exampleValue (field: FieldDescriptor, value: FieldValue): FieldValue {
  if (typeof value !== 'string' || value.trim() !== '') return value
  if (field.kind === 'color') return '#000000'
  if (field.kind === 'image') return 'https://images.example.com/photo.png'
  return field.label
}

/** Throws when `variant` is not one of the definition's content variants. */
export function describeTemplate (
  entry: TemplateRegistryEntry,
  definition: TemplateDefinition,
  variant: string = definition.variants.default
): TemplateDescription {
  const resolved = resolveTemplateData(definition, variant, {}, entry.assets) as Record<string, FieldValue>
  const fields = Object.entries(definition.fields).map(([key, field]) => {
    const description = describeField(key, field, resolved[key], entry.assets)
    if (field.kind === 'image') description.source = resolveImageValue(definition, key, variant, {}, entry.assets).source
    return description
  })

  const properties: Record<string, unknown> = {}
  for (const field of fields) properties[field.key] = fieldSchema(definition.fields[field.key], field.required, entry.assets)

  const exampleData: Record<string, FieldValue> = {}
  for (const field of fields) {
    if (field.inputRequired) exampleData[field.key] = exampleValue(definition.fields[field.key], field.value)
  }

  return {
    ...summarizeTemplate(entry),
    ...(entry.meta.marketingDescription === undefined ? {} : { marketingDescription: entry.meta.marketingDescription }),
    variant,
    fields,
    dataSchema: {
      type: 'object',
      properties,
      required: fields.filter((field) => field.inputRequired).map((field) => field.key),
      additionalProperties: false
    },
    example: { template: entry.slug, variant, data: exampleData }
  }
}
