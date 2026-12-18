import type { McpServer } from '@modelcontextprotocol/server'
import { z } from 'zod'

import type { ImageRenderRuntimeConfig } from '@/server/config'
import { failure } from '@/server/image-handler/errors'
import { createRequestDeadline } from '@/server/image-handler/request-deadline'
import { renderTemplateRequest } from '@/server/image-handler/render-request'
import {
  defaultPreviewSize,
  isRegionInside,
  maxPreviewSide,
  maxPreviewSize,
  minPreviewSize,
  previewQuality,
  previewScale,
  readImageSize
} from '../preview'
import {
  dataInput,
  findTemplate,
  imageRenderPath,
  isToolResult,
  renderFailureResult,
  templateInput,
  toolError,
  unknownVariant,
  variantInput,
  type ToolContext
} from './shared'

const regionInput = z.object({
  x: z.number().int().min(0).describe('Left edge in template pixels.'),
  y: z.number().int().min(0).describe('Top edge in template pixels.'),
  width: z.number().int().min(1).describe('Width in template pixels.'),
  height: z.number().int().min(1).describe('Height in template pixels.')
}).optional().describe('Zoom into this area of the canvas instead of previewing all of it, for example to read small text on a large poster. Coordinates use the template\'s own pixel size reported by list_templates.')

export function registerPreviewTemplate (server: McpServer, { templates, getConfig }: ToolContext): void {
  server.registerTool('preview_template', {
    title: 'Preview template',
    description: [
      'Renders a template directly at reduced resolution and returns a JPEG preview so you can see the result; large canvases cost about the same as small ones.',
      `The preview keeps the aspect ratio, has at most size×size pixels and ${maxPreviewSide} px per side, and is never upscaled.`,
      'Pass region to zoom into part of the canvas.',
      `The preview is context for you, not a deliverable: to produce the full-resolution PNG, POST the same { template, variant, data } JSON to ${imageRenderPath} on this FrameKit server.`
    ].join(' '),
    inputSchema: z.object({
      template: templateInput,
      variant: variantInput,
      data: dataInput,
      size: z.number().int().min(minPreviewSize).max(maxPreviewSize).default(defaultPreviewSize)
        .describe('Pixel budget expressed as the side of an equivalent square: the preview has at most size×size pixels.'),
      region: regionInput
    }),
    annotations: { readOnlyHint: true, openWorldHint: true }
  }, async ({ template, variant, data, size, region }, ctx) => {
    let config: ImageRenderRuntimeConfig
    try {
      config = getConfig()
    } catch (error) {
      return renderFailureResult(failure('api_not_configured', error))
    }

    const entry = findTemplate(templates, template)
    if (isToolResult(entry)) return entry
    if (variant !== undefined && !entry.variantKeys.includes(variant)) return unknownVariant(entry, variant)
    if (region !== undefined && !isRegionInside(region, entry.width, entry.height)) {
      return toolError('invalid_region', `The region must lie inside the ${entry.width}x${entry.height} canvas.`)
    }

    const area = region ?? { width: entry.width, height: entry.height }
    const scale = previewScale(area.width, area.height, size)
    const deadline = createRequestDeadline(ctx.mcpReq.signal, config.renderTimeoutMs)
    try {
      const result = await renderTemplateRequest({
        templates,
        request: { template, ...(variant === undefined ? {} : { variant }), data: data ?? {} },
        config,
        deadline,
        preview: { scale, quality: previewQuality, ...(region === undefined ? {} : { region }) }
      })
      const previewSize = await readImageSize(result.bytes)

      return {
        content: [
          { type: 'image', data: result.bytes.toString('base64'), mimeType: 'image/jpeg' },
          {
            type: 'text',
            text: JSON.stringify({
              template: result.slug,
              variant: result.variant,
              renderedSize: { width: result.width, height: result.height },
              ...(region === undefined ? {} : { region }),
              preview: { mimeType: 'image/jpeg', ...previewSize, scale: Number(scale.toFixed(4)), bytes: result.bytes.byteLength },
              timings: result.timings,
              fullImage: `POST the same template, variant, and data as JSON to ${imageRenderPath} to get the ${result.width}x${result.height} PNG.`
            })
          }
        ]
      }
    } catch (error) {
      return renderFailureResult(error, deadline)
    } finally {
      deadline.cleanup()
    }
  })
}
