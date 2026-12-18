import type { McpServer } from '@modelcontextprotocol/server'
import { z } from 'zod'

import { matchesTemplateFilter, summarizeTemplate } from '../describe-template'
import { jsonResult, type ToolContext } from './shared'

export function registerListTemplates (server: McpServer, { templates }: ToolContext): void {
  server.registerTool('list_templates', {
    title: 'List templates',
    description: 'Lists the available FrameKit templates with their slug, title, description, tags, size in pixels, and content variants.',
    inputSchema: z.object({
      query: z.string().optional().describe('Case-insensitive text matched against slug, title, description, and tags.'),
      tag: z.string().optional().describe('Only return templates with this tag (case-insensitive).')
    }),
    annotations: { readOnlyHint: true, openWorldHint: false }
  }, async ({ query, tag }) => {
    const summaries = templates.map(summarizeTemplate).filter((summary) => matchesTemplateFilter(summary, { query, tag }))
    return jsonResult({ count: summaries.length, templates: summaries })
  })
}
