import { resolveTemplateData } from '@/core/template-data/resolve-template-data'
import { validateTemplateData } from '@/core/validation'
import { ImageRenderError } from '@/server/errors'
import { decodeDataUrl } from '@/server/image-input/data-url'
import { isSafeRootRelativePath, parseRemoteTarget } from '@/server/image-input/remote-target'
import { unsupportedImage } from '@/server/image-input/shared'
import { resolveImageValue, type ImageValueSource } from '@/core/template-data/resolve-image'
import type { TemplateDefinition, TemplateRegistryEntry } from '@/types'

type FieldValue = string | number | boolean

export type TemplateDataFieldError =
  | { code: 'unknown_field' }
  | { code: 'invalid_type'; expected: 'string' | 'number' | 'boolean' }
  | { code: 'unsupported_image' | 'image_host_not_allowed' | 'request_too_large' }
  | ReturnType<typeof validateTemplateData>[string]

export type TemplateDataValidationResult =
  | {
    valid: true
    variant: string
    data: Record<string, FieldValue>
    /** Where each image field's value came from: `edit` is the request data. */
    imageSources: Record<string, ImageValueSource>
  }
  | { valid: false; variant: string; fields: Record<string, TemplateDataFieldError> }

/** Checks an image source without downloading it, mirroring what the render pipeline accepts. */
function checkImageSource (value: string, allowedImageHosts: ReadonlySet<string>): void {
  if (/^data:/i.test(value)) {
    decodeDataUrl(value)
    return
  }
  if (isSafeRootRelativePath(value)) return
  if (/^https?:\/\//i.test(value)) {
    parseRemoteTarget(value, allowedImageHosts)
    return
  }
  unsupportedImage()
}

function imageErrorCode (error: unknown): 'unsupported_image' | 'image_host_not_allowed' | 'request_too_large' {
  if (error instanceof ImageRenderError && (error.code === 'image_host_not_allowed' || error.code === 'request_too_large')) return error.code
  return 'unsupported_image'
}

/** Abbreviates data URLs so validation results do not echo image bytes back to the client. */
function summarizeValue (value: FieldValue): FieldValue {
  if (typeof value !== 'string' || !/^data:/i.test(value)) return value
  const comma = value.indexOf(',')
  return `${value.slice(0, comma + 1)}… (${value.length - comma - 1} base64 characters)`
}

/** Validates request data against a definition without fetching images or opening the render browser. */
export function validateTemplateRequestData ({
  entry,
  definition,
  variant,
  data,
  allowedImageHosts
}: {
  entry: TemplateRegistryEntry
  definition: TemplateDefinition
  variant: string
  data: Record<string, unknown>
  allowedImageHosts: ReadonlySet<string>
}): TemplateDataValidationResult {
  const errors: Record<string, TemplateDataFieldError> = {}
  const edits: Record<string, FieldValue> = {}
  const assets = entry.assets

  for (const [key, value] of Object.entries(data)) {
    if (!Object.hasOwn(definition.fields, key)) {
      errors[key] = { code: 'unknown_field' }
      continue
    }

    const field = definition.fields[key]
    const expected = field.kind === 'number' ? 'number' : field.kind === 'boolean' ? 'boolean' : 'string'
    const actual = typeof value
    if (actual !== expected || (expected === 'number' && !Number.isFinite(value))) {
      errors[key] = { code: 'invalid_type', expected }
      continue
    }

    if (field.kind !== 'image') {
      edits[key] = value as FieldValue
      continue
    }

    if (value !== '') {
      try {
        checkImageSource(value as string, allowedImageHosts)
      } catch (error) {
        errors[key] = { code: imageErrorCode(error) }
        continue
      }
    }
    edits[key] = value as string
  }

  const resolved = resolveTemplateData(definition, variant, edits, assets) as Record<string, FieldValue>
  for (const [key, error] of Object.entries(validateTemplateData(definition, resolved))) {
    errors[key] ??= error
  }

  if (Object.keys(errors).length > 0) return { valid: false, variant, fields: errors }

  const summarized: Record<string, FieldValue> = {}
  for (const [key, value] of Object.entries(resolved)) summarized[key] = summarizeValue(value)
  const imageSources: Record<string, ImageValueSource> = {}
  for (const [key, field] of Object.entries(definition.fields)) {
    if (field.kind === 'image') imageSources[key] = resolveImageValue(definition, key, variant, edits, assets).source
  }
  return { valid: true, variant, data: summarized, imageSources }
}
