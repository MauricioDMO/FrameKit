import { createFrameKitMcpHandler } from '@mauriciodmo/framekit/mcp'
import { templates } from '@framekit/generated/templates'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const handler = createFrameKitMcpHandler(templates)

export const GET = handler
export const POST = handler
export const DELETE = handler
