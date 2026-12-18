import type { McpServer } from '@modelcontextprotocol/server'
import { z } from 'zod'

import { failure } from '@/server/image-handler/errors'
import { validateTemplateRequestData } from '../validate-template-data'
import { dataInput, isToolResult, jsonResult, loadTemplate, renderFailureResult, templateInput, variantInput, type ToolContext } from './shared'

export function registerValidateTemplateData (server: McpServer, { templates, getConfig }: ToolContext): void {
  server.registerTool('validate_template_data', {
    title: 'Validate template data',
    description: 'Checks a render payload without rendering: unknown fields, value types, required fields, text length, number range and step, colors, choices, and image source syntax. Remote images are not downloaded.',
    inputSchema: z.object({ template: templateInput, variant: variantInput, data: dataInput }),
    annotations: { readOnlyHint: true, openWorldHint: false }
  }, async ({ template, variant, data }, ctx) => {
    let allowedImageHosts: ReadonlySet<string>
    try {
      allowedImageHosts = getConfig().allowedImageHosts
    } catch (error) {
      return renderFailureResult(failure('api_not_configured', error))
    }

    const loaded = await loadTemplate(templates, template, variant, ctx.mcpReq.signal)
    if (isToolResult(loaded)) return loaded
    return jsonResult(validateTemplateRequestData({ ...loaded, data: data ?? {}, allowedImageHosts }))
  })
}
