import type { ImageRenderRequest, ImageRenderRuntimeConfig } from '@/server/config'
import type { RenderInputImages } from '@/server/image-input'
import { renderTemplateImage, type RenderPreviewOptions, type RenderTimings } from '@/server/render-image'
import type { TemplateRegistryEntry } from '@/types'
import { failure } from './errors'
import type { RequestDeadline } from './request-deadline'
import { awaitWithAbort, throwIfAborted } from './request-deadline'
import { loadDefinition, resolveRenderPayload } from './render-payload'

export interface TemplateRenderResult {
  slug: string
  variant: string
  width: number
  height: number
  bytes: Buffer
  timings: RenderTimings
}

interface RenderTemplateRequestOptions {
  templates: readonly TemplateRegistryEntry[]
  request: ImageRenderRequest
  config: ImageRenderRuntimeConfig
  deadline: RequestDeadline
  /** Capture a scaled-down JPEG instead of the full-resolution PNG. */
  preview?: RenderPreviewOptions
}

/** Resolves, validates, and renders a parsed request; throws `ImageRenderError` on failure. */
export async function renderTemplateRequest ({
  templates,
  request,
  config,
  deadline,
  preview
}: RenderTemplateRequestOptions): Promise<TemplateRenderResult> {
  throwIfAborted(deadline)

  const entry = templates.find((candidate) => candidate.slug === request.template)
  if (entry === undefined) throw failure('template_not_found')

  const definition = await loadDefinition(entry, deadline.signal)
  const inputImages: RenderInputImages = new Map()
  const payload = await resolveRenderPayload({
    entry,
    definition,
    request,
    config,
    deadline,
    inputImages
  })
  throwIfAborted(deadline)

  const timings: RenderTimings = {}
  const bytes = await awaitWithAbort(() => renderTemplateImage({ payload, config, signal: deadline.signal, inputImages, timings, renderMode: definition.renderMode, ...(preview === undefined ? {} : { preview }) }), deadline.signal)
  throwIfAborted(deadline)

  return {
    slug: entry.slug,
    variant: payload.variant,
    width: payload.width,
    height: payload.height,
    bytes,
    timings
  }
}
