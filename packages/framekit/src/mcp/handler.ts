import { createMcpHandler } from 'mcp-handler'

import manifest from '../../package.json'
import { authenticateApiToken } from '@/server/access/api-tokens'
import { isAuthenticationEnabled } from '@/server/access/config'
import { ImageRenderError } from '@/server/errors'
import { failure, publicMessageFor } from '@/server/image-handler/errors'
import { errorResponse } from '@/server/image-handler/response'
import type { TemplateRegistryEntry } from '@/types'
import { imageRenderPath, registerTools } from './tools'

const instructions = [
  'FrameKit renders PNG images from code-defined templates.',
  'Typical flow: list_templates to find a template, get_template to read its fields, variants, and defaults,',
  'validate_template_data to check a payload cheaply, then preview_template to see a small JPEG of the result.',
  'Only send fields you want to change; omitted fields use the template defaults for the chosen variant.',
  `Previews are context for you; the full-resolution PNG comes from POST ${imageRenderPath} with the same JSON body.`
].join(' ')

function readBearerCredential (authorization: string | null): string | undefined {
  if (authorization === null) return undefined
  const match = /^Bearer ([^\s,]+)$/i.exec(authorization)
  return match === null ? undefined : match[1]
}

/**
 * Creates a stateless Model Context Protocol handler for a Next.js route (for example `app/api/mcp/route.ts`).
 * When FRAMEKIT_AUTH_ENABLED is "true", every request needs a FrameKit API token as a Bearer credential,
 * matching the image rendering API.
 */
export function createFrameKitMcpHandler (
  templates: readonly TemplateRegistryEntry[],
  env?: NodeJS.ProcessEnv
): (request: Request) => Promise<Response> {
  let mcpHandler: ((request: Request) => Promise<Response>) | undefined

  return async function frameKitMcpHandler (request: Request): Promise<Response> {
    const runtimeEnv = env ?? process.env

    let authenticationEnabled: boolean
    try {
      authenticationEnabled = isAuthenticationEnabled(runtimeEnv)
    } catch (error) {
      return errorResponse(failure('api_not_configured', error))
    }

    if (authenticationEnabled) {
      const credential = readBearerCredential(request.headers.get('authorization'))
      if (credential === undefined || authenticateApiToken(credential, runtimeEnv) === undefined) {
        return errorResponse(new ImageRenderError({ code: 'unauthorized', message: publicMessageFor('unauthorized') }))
      }
    }

    mcpHandler ??= createMcpHandler((server) => registerTools(server, templates, runtimeEnv), {
      serverInfo: { name: 'framekit', version: manifest.version },
      instructions
    })
    return mcpHandler(request)
  }
}
