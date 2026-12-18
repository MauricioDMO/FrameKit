import type { CallToolResult } from '@modelcontextprotocol/server'
import { z } from 'zod'

import type { ImageRenderRuntimeConfig } from '@/server/config'
import { publicMessageFor } from '@/server/image-handler/errors'
import { normalizeFailure } from '@/server/image-handler/request-deadline'
import type { RequestDeadline } from '@/server/image-handler/request-deadline'
import { loadDefinition } from '@/server/image-handler/render-payload'
import { safeFields } from '@/server/image-handler/response'
import type { TemplateDefinition, TemplateRegistryEntry } from '@/types'

export const imageRenderPath = '/api/framekit/images/render'

/** Shared state handed to every tool registration. */
export interface ToolContext {
  templates: readonly TemplateRegistryEntry[]
  /** Parses the render configuration once; throws `ImageRenderError` when the environment is invalid. */
  getConfig: () => ImageRenderRuntimeConfig
}

export const templateInput = z.string().min(1).describe('Template slug, for example "social/announcement". Use list_templates to discover slugs.')
export const variantInput = z.string().min(1).optional().describe('Content variant key. Defaults to the template\'s default variant.')
export const dataInput = z.record(z.string(), z.union([z.string(), z.number(), z.boolean()]))
  .optional()
  .describe('Field values keyed by field key. Omitted fields use the variant defaults. See get_template for each field\'s type and constraints.')

export function jsonResult (value: unknown): CallToolResult {
  return { content: [{ type: 'text', text: JSON.stringify(value) }] }
}

export function toolError (error: string, message: string, extra: Record<string, unknown> = {}): CallToolResult {
  return { isError: true, content: [{ type: 'text', text: JSON.stringify({ error, message, ...extra }) }] }
}

/** Maps a render pipeline failure to the same public code, message, and safe field errors as the HTTP API. */
export function renderFailureResult (error: unknown, deadline?: RequestDeadline): CallToolResult {
  const normalized = normalizeFailure(error, deadline)
  const fields = normalized.code === 'invalid_template_data' ? safeFields(normalized.fields) : undefined
  return toolError(normalized.code, publicMessageFor(normalized.code), fields === undefined ? {} : { fields })
}

export function isToolResult (value: unknown): value is CallToolResult {
  return typeof value === 'object' && value !== null && 'content' in value
}

export function findTemplate (templates: readonly TemplateRegistryEntry[], slug: string): TemplateRegistryEntry | CallToolResult {
  const entry = templates.find((candidate) => candidate.slug === slug)
  if (entry !== undefined) return entry
  return toolError('template_not_found', `Template "${slug}" does not exist. Call list_templates to see the available slugs.`)
}

export function unknownVariant (entry: TemplateRegistryEntry, variant: string): CallToolResult {
  return toolError('invalid_variant', `Variant "${variant}" does not exist for "${entry.slug}". Available variants: ${entry.variantKeys.join(', ')}.`)
}

/** Finds and loads a template definition and selects the variant, or returns the tool error to send. */
export async function loadTemplate (
  templates: readonly TemplateRegistryEntry[],
  slug: string,
  variant: string | undefined,
  signal: AbortSignal
): Promise<{ entry: TemplateRegistryEntry; definition: TemplateDefinition; variant: string } | CallToolResult> {
  const entry = findTemplate(templates, slug)
  if (isToolResult(entry)) return entry

  let definition: TemplateDefinition
  try {
    definition = await loadDefinition(entry, signal)
  } catch (error) {
    return renderFailureResult(error)
  }

  const selected = variant ?? definition.variants.default
  if (!Object.hasOwn(definition.content, selected)) return unknownVariant(entry, selected)
  return { entry, definition, variant: selected }
}
