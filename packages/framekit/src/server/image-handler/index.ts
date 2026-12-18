import { authenticateApiToken } from '@/server/access/api-tokens'
import { isAuthenticationEnabled } from '@/server/access/config'
import { getSession } from '@/server/access/sessions'
import { isSameOrigin } from '@/server/access/http/origin'
import { readSessionCookie } from '@/server/access/http/session'
import type { ImageRenderRuntimeConfig } from '@/server/config'
import { parseImageRenderConfig } from '@/server/config'
import type { TemplateRegistryEntry } from '@/types'
import { readJsonBody } from '@/server/request-body'
import { failure } from './errors'
import { createRequestDeadline, normalizeFailure } from './request-deadline'
import { parseImageRequest } from './parse-request'
import { renderTemplateRequest } from './render-request'
import { errorResponse, successResponse } from './response'

function readBearerCredential (authorization: string | null): string | undefined {
  if (authorization === null) return undefined

  const match = /^Bearer ([^\s,]+)$/i.exec(authorization)
  if (match === null || match[0] !== authorization) return undefined
  return match[1]
}

function authenticateStudioImageRequest (request: Request, env: NodeJS.ProcessEnv): boolean {
  const authorization = request.headers.get('authorization')
  if (authorization !== null) {
    const credential = readBearerCredential(authorization)
    return credential !== undefined && authenticateApiToken(credential, env) !== undefined
  }

  if (!isSameOrigin(request)) return false
  return getSession(readSessionCookie(request), { env }) !== undefined
}

function createStudioImageHandlerInternal (
  templates: readonly TemplateRegistryEntry[],
  env: NodeJS.ProcessEnv
): (request: Request) => Promise<Response> {
  return async function imageHandler (request: Request): Promise<Response> {
    let config: ImageRenderRuntimeConfig
    let authenticationEnabled: boolean
    try {
      config = parseImageRenderConfig(env)
      authenticationEnabled = isAuthenticationEnabled(env)
    } catch (error) {
      return errorResponse(failure('api_not_configured', error))
    }

    const deadline = createRequestDeadline(request.signal, config.renderTimeoutMs)
    try {
      if (authenticationEnabled && !authenticateStudioImageRequest(request, env)) {
        return errorResponse(failure('unauthorized'))
      }

      const requestData = parseImageRequest(await readJsonBody(request, deadline.signal))
      const { slug, bytes, timings } = await renderTemplateRequest({ templates, request: requestData, config, deadline })
      return successResponse(slug, bytes, timings)
    } catch (error) {
      return errorResponse(normalizeFailure(error, deadline))
    } finally {
      deadline.cleanup()
    }
  }
}

export function createStudioImageHandler (templates: readonly TemplateRegistryEntry[], env: NodeJS.ProcessEnv = process.env): (request: Request) => Promise<Response> {
  return createStudioImageHandlerInternal(templates, env)
}
