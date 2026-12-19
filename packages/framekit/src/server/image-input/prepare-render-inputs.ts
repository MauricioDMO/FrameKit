import type { TemplateAssetManifest, TemplateBase } from '@/types'
import { isPlainObject } from '@/core/validation/utils'
import { decodeDataUrl } from './data-url'
import { fetchRemoteRasterImage } from './remote-image'
import { isSafeRootRelativePath, parseRemoteTarget } from './remote-target'
import { canonicalDataUrl, invalidTemplateData, throwIfAborted, unsupportedImage, type RasterInput } from './shared'

// Render-only URLs the render browser answers from memory, so image bytes never travel
// as base64 through the render payload, the RSC stream, the HTML, or the page's JavaScript.
export const renderInputPathPrefix = '/framekit/render-input/'

export type RenderInputImages = Map<string, RasterInput>

interface PrepareRenderInputsOptions {
  definition: TemplateBase
  variant: string
  data?: unknown
  assets: TemplateAssetManifest
  allowedImageHosts: ReadonlySet<string>
  signal?: AbortSignal
  /** When provided, raster inputs are stored here and referenced by render-input paths instead of data URLs. */
  inputImages?: RenderInputImages
}

interface PreparedRenderInputs {
  edits: Record<string, unknown>
  assets: TemplateAssetManifest
}

async function loadImageSource (
  value: unknown,
  allowedImageHosts: ReadonlySet<string>,
  signal: AbortSignal | undefined
): Promise<string | RasterInput> {
  if (typeof value !== 'string' || value === '') unsupportedImage()
  throwIfAborted(signal)

  if (/^data:/i.test(value)) return decodeDataUrl(value)
  if (isSafeRootRelativePath(value)) return value

  if (/^https?:\/\//i.test(value)) {
    const url = parseRemoteTarget(value, allowedImageHosts)
    return fetchRemoteRasterImage(url, allowedImageHosts, signal)
  }

  unsupportedImage()
}

async function prepareImageSource (
  value: unknown,
  allowedImageHosts: ReadonlySet<string>,
  signal: AbortSignal | undefined,
  inputImages: RenderInputImages | undefined
): Promise<string> {
  const source = await loadImageSource(value, allowedImageHosts, signal)
  if (typeof source === 'string') return source
  if (inputImages === undefined) return canonicalDataUrl(source.mimeType, source.bytes)

  const path = `${renderInputPathPrefix}${inputImages.size}`
  inputImages.set(path, source)
  return path
}

export async function prepareRenderInputs ({
  definition,
  variant,
  data,
  assets,
  allowedImageHosts,
  signal,
  inputImages
}: PrepareRenderInputsOptions): Promise<PreparedRenderInputs> {
  throwIfAborted(signal)

  const inputData = data === undefined ? {} : data
  if (!isPlainObject(inputData)) invalidTemplateData()

  for (const key of Object.keys(inputData)) {
    if (!Object.hasOwn(definition.fields, key)) invalidTemplateData()
  }
  if (!Object.hasOwn(definition.content, variant)) invalidTemplateData()

  const preparedAssets: TemplateAssetManifest = {
    ...assets,
    common: { ...assets.common },
    variants: { ...assets.variants }
  }
  let selectedVariantAssets: Record<string, string> | undefined
  const edits: Record<string, unknown> = {}

  for (const [key, value] of Object.entries(inputData)) {
    const field = definition.fields[key]
    if (field.kind !== 'image') {
      edits[key] = value
      continue
    }

    // An empty string explicitly removes the image; required fields still fail data validation.
    const preparedValue = value === '' ? '' : await prepareImageSource(value, allowedImageHosts, signal, inputImages)
    edits[key] = preparedValue
    if (preparedValue === '') continue

    // Mirrors the image into the deprecated `assets` render prop for templates that still read it.
    if (field.scope === 'common') {
      preparedAssets.common[key] = preparedValue
      continue
    }

    selectedVariantAssets ??= { ...(assets.variants[variant] ?? {}) }
    preparedAssets.variants[variant] = selectedVariantAssets
    selectedVariantAssets[key] = preparedValue
  }

  return { edits, assets: preparedAssets }
}
