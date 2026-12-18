import type { McpServer } from '@modelcontextprotocol/server'

import { parseImageRenderConfig } from '@/server/config'
import type { ImageRenderRuntimeConfig } from '@/server/config'
import type { TemplateRegistryEntry } from '@/types'
import { registerGetTemplate } from './get-template'
import { registerListTemplates } from './list-templates'
import { registerPreviewTemplate } from './preview-template'
import type { ToolContext } from './shared'
import { registerValidateTemplateData } from './validate-template-data'

export { imageRenderPath } from './shared'

export function registerTools (server: McpServer, templates: readonly TemplateRegistryEntry[], env: NodeJS.ProcessEnv): void {
  let config: ImageRenderRuntimeConfig | undefined
  const context: ToolContext = {
    templates,
    getConfig: () => {
      config ??= parseImageRenderConfig(env)
      return config
    }
  }

  registerListTemplates(server, context)
  registerGetTemplate(server, context)
  registerValidateTemplateData(server, context)
  registerPreviewTemplate(server, context)
}
