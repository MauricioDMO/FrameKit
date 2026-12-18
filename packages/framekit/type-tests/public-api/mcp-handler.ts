import { createFrameKitMcpHandler } from '@mauriciodmo/framekit/mcp'
import type { TemplateRegistryEntry } from '@mauriciodmo/framekit'

const templates = [] as readonly TemplateRegistryEntry[]
const handler: (request: Request) => Promise<Response> = createFrameKitMcpHandler(templates)
const withEnv: (request: Request) => Promise<Response> = createFrameKitMcpHandler(templates, { FRAMEKIT_AUTH_ENABLED: 'false' })

// @ts-expect-error The handler needs the generated template registry.
createFrameKitMcpHandler()

export { handler, withEnv }
