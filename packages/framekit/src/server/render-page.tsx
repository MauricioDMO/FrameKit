import type { ComponentType } from 'react'
import { headers } from 'next/headers'
import { notFound } from 'next/navigation'

import { validateTemplateDefinition } from '@/core/validation'
import { TemplateCanvas } from '@/shared/template-canvas'
import type { ResolvedRenderPayload, TemplateDefinition, TemplateRegistryEntry } from '@/types'
import { loadRenderRequest } from './render-job'

interface RenderClientProps {
  payload: ResolvedRenderPayload
}

interface RenderPageProps {
  params: Promise<{ id: string }>
}

export function createRenderPage (RenderClient: ComponentType<RenderClientProps>) {
  return async function RenderPage ({ params }: RenderPageProps) {
    const { id } = await params
    const requestHeaders = await headers()
    const token = requestHeaders.get('x-framekit-render-token')
    if (token === null) notFound()

    const payload = loadRenderRequest(id, token)
    if (payload === undefined) notFound()

    return <RenderClient payload={payload} />
  }
}

function RenderError ({ code }: { code: string }) {
  return <main data-framekit-render-state="error" data-framekit-render-error={code} />
}

/**
 * Server component for the capture page. Templates declared `renderMode: 'static'` render here,
 * once, as React Server Components and the page needs no JavaScript; every other template is
 * handed to `BrowserRenderClient` (from `createRenderClient`), which mounts it in the browser.
 * Errors thrown while rendering a static template fail the page with HTTP 500.
 */
export function createServerRenderClient (
  templates: readonly TemplateRegistryEntry[],
  BrowserRenderClient: ComponentType<RenderClientProps>
) {
  return async function ServerRenderClient ({ payload }: RenderClientProps) {
    const entry = templates.find((candidate) => candidate.slug === payload.template)
    if (entry === undefined) return <RenderError code="template_not_found" />

    let definition: TemplateDefinition
    try {
      const result = validateTemplateDefinition((await entry.load()).default)
      if (!result.success) return <RenderError code="invalid_definition" />
      definition = result.definition
    } catch {
      return <RenderError code="template_load_failed" />
    }

    if (definition.renderMode !== 'static') return <BrowserRenderClient payload={payload} />

    if (
      definition.width !== payload.width ||
      definition.height !== payload.height ||
      !Object.hasOwn(definition.content, payload.variant)
    ) {
      return <RenderError code="job_definition_mismatch" />
    }

    return (
      <main data-framekit-render-state="ready" data-framekit-render-mode="static">
        <TemplateCanvas<TemplateDefinition>
          definition={definition}
          data={payload.data}
          assets={payload.assets}
          variant={payload.variant}
        />
      </main>
    )
  }
}
