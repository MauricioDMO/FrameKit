import type { McpServer } from '@modelcontextprotocol/server'
import { z } from 'zod'

import { describeTemplate } from '../describe-template'
import { isToolResult, jsonResult, loadTemplate, templateInput, variantInput, type ToolContext } from './shared'

export function registerGetTemplate (server: McpServer, { templates }: ToolContext): void {
  server.registerTool('get_template', {
    title: 'Get template fields',
    description: 'Describes a template\'s fields for one variant: type, label, whether it is required, whether the caller must send it, its default, the value used when omitted, constraints, choice options, plus a JSON Schema for `data` and an example render request.',
    inputSchema: z.object({ template: templateInput, variant: variantInput }),
    annotations: { readOnlyHint: true, openWorldHint: false }
  }, async ({ template, variant }, ctx) => {
    const loaded = await loadTemplate(templates, template, variant, ctx.mcpReq.signal)
    if (isToolResult(loaded)) return loaded
    return jsonResult(describeTemplate(loaded.entry, loaded.definition, loaded.variant))
  })
}
