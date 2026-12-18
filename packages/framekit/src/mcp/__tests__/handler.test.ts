import sharp from 'sharp'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createApiToken } from '@/server/access/api-tokens'
import { getDatabase, resetDatabaseForTests } from '@/server/access/database'
import { createFrameKitMcpHandler } from '@/mcp/handler'
import { createCardEntry } from './fixtures'

const mocks = vi.hoisted(() => ({ render: vi.fn() }))

vi.mock('@/server/render-image', () => ({ renderTemplateImage: mocks.render }))

interface ToolResult {
  isError?: boolean
  content: Array<{ type: string; text?: string; data?: string; mimeType?: string }>
}

let rpcId = 0

function mcpRequest (method: string, params: Record<string, unknown>, headers: Record<string, string> = {}): Request {
  rpcId += 1
  return new Request('http://localhost/api/mcp', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      'mcp-protocol-version': '2025-06-18',
      ...headers
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: rpcId, method, params })
  })
}

async function readRpcResult<T> (response: Response): Promise<T> {
  expect(response.status).toBe(200)
  const body = await response.text()
  const json = response.headers.get('content-type')?.includes('text/event-stream')
    ? body.split('\n').filter((line) => line.startsWith('data:')).map((line) => line.slice(5)).join('')
    : body
  const message = JSON.parse(json) as { result?: T; error?: unknown }
  expect(message.error).toBeUndefined()
  return message.result as T
}

async function callTool (handler: (request: Request) => Promise<Response>, name: string, args: Record<string, unknown>): Promise<ToolResult> {
  return await readRpcResult<ToolResult>(await handler(mcpRequest('tools/call', { name, arguments: args })))
}

function toolErrorBody (result: ToolResult): Record<string, unknown> {
  expect(result.isError).toBe(true)
  return JSON.parse(result.content[0].text ?? '') as Record<string, unknown>
}

beforeEach(() => {
  resetDatabaseForTests()
  vi.stubEnv('FRAMEKIT_DATABASE_PATH', ':memory:')
  vi.stubEnv('FRAMEKIT_AUTH_ENABLED', 'false')
  vi.stubEnv('PORT', '3000')
  vi.stubEnv('FRAMEKIT_ALLOWED_IMAGE_HOSTS', '')
  vi.stubEnv('FRAMEKIT_MAX_CONCURRENT_RENDERS', '2')
  vi.stubEnv('FRAMEKIT_RENDER_TIMEOUT_MS', '30000')
  mocks.render.mockReset()
})

afterEach(() => {
  resetDatabaseForTests()
  vi.unstubAllEnvs()
})

describe('createFrameKitMcpHandler', () => {
  it('lists the FrameKit tools', async () => {
    const result = await readRpcResult<{ tools: Array<{ name: string }> }>(
      await createFrameKitMcpHandler([createCardEntry()])(mcpRequest('tools/list', {}))
    )

    expect(result.tools.map((tool) => tool.name).sort()).toEqual([
      'get_template',
      'list_templates',
      'preview_template',
      'validate_template_data'
    ])
  })

  it('requires a valid FrameKit API token when authentication is enabled', async () => {
    vi.stubEnv('FRAMEKIT_AUTH_ENABLED', 'true')
    getDatabase().prepare(`
      INSERT INTO users (id, username, password_hash, role, active, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run('mcp-user', 'mcp-user', 'test-hash', 'user', 1, 1, 1)
    const { token } = createApiToken('mcp-user', 'MCP handler test')
    const handler = createFrameKitMcpHandler([createCardEntry()])

    const missing = await handler(mcpRequest('tools/list', {}))
    const invalid = await handler(mcpRequest('tools/list', {}, { authorization: 'Bearer wrong' }))
    const valid = await handler(mcpRequest('tools/list', {}, { authorization: `Bearer ${token}` }))

    expect(missing.status).toBe(401)
    expect(missing.headers.get('www-authenticate')).toBe('Bearer')
    expect(await missing.json()).toMatchObject({ error: 'unauthorized' })
    expect(invalid.status).toBe(401)
    expect((await readRpcResult<{ tools: unknown[] }>(valid)).tools).toHaveLength(4)
  })

  it('reports unknown templates and variants as tool errors', async () => {
    const handler = createFrameKitMcpHandler([createCardEntry()])

    const template = await callTool(handler, 'get_template', { template: 'social/missing' })
    const variant = await callTool(handler, 'get_template', { template: 'social/card', variant: 'fr' })

    expect(toolErrorBody(template).error).toBe('template_not_found')
    expect(toolErrorBody(variant).error).toBe('invalid_variant')
  })

  it('asks the renderer for a pixel-budget JPEG and returns it with its size', async () => {
    const jpeg = await sharp({
      create: { width: 349, height: 183, channels: 3, background: { r: 10, g: 20, b: 30 } }
    }).jpeg().toBuffer()
    mocks.render.mockResolvedValue(jpeg)

    const result = await callTool(createFrameKitMcpHandler([createCardEntry()]), 'preview_template', {
      template: 'social/card',
      data: { headline: 'Launch', photo: '/assets/photo.png' },
      size: 256
    })

    expect(result.isError).toBeUndefined()
    const { preview } = mocks.render.mock.calls[0][0]
    expect(preview.scale).toBeCloseTo(256 / Math.sqrt(1200 * 630))
    expect(preview.region).toBeUndefined()
    const image = result.content.find((block) => block.type === 'image')
    expect(image).toMatchObject({ mimeType: 'image/jpeg', data: jpeg.toString('base64') })
    const summary = JSON.parse(result.content.find((block) => block.type === 'text')?.text ?? '')
    expect(summary).toMatchObject({
      template: 'social/card',
      variant: 'en',
      renderedSize: { width: 1200, height: 630 },
      preview: { width: 349, height: 183 }
    })
  })

  it('zooms into a region inside the canvas and rejects one outside it', async () => {
    mocks.render.mockResolvedValue(await sharp({
      create: { width: 300, height: 200, channels: 3, background: { r: 0, g: 0, b: 0 } }
    }).jpeg().toBuffer())
    const handler = createFrameKitMcpHandler([createCardEntry()])
    const data = { headline: 'Launch', photo: '/assets/photo.png' }

    const zoomed = await callTool(handler, 'preview_template', { template: 'social/card', data, region: { x: 900, y: 430, width: 300, height: 200 } })
    expect(zoomed.isError).toBeUndefined()
    expect(mocks.render.mock.calls[0][0].preview).toMatchObject({ scale: 1, region: { x: 900, y: 430, width: 300, height: 200 } })

    const outside = await callTool(handler, 'preview_template', { template: 'social/card', data, region: { x: 1000, y: 0, width: 300, height: 100 } })
    expect(toolErrorBody(outside)).toMatchObject({ error: 'invalid_region' })
    expect(mocks.render).toHaveBeenCalledTimes(1)
  })

  it('maps invalid template data to a tool error without rendering', async () => {
    const result = await callTool(createFrameKitMcpHandler([createCardEntry()]), 'preview_template', {
      template: 'social/card',
      data: { headline: 'Launch', photo: '/assets/photo.png', count: 99 }
    })

    expect(toolErrorBody(result)).toMatchObject({
      error: 'invalid_template_data',
      fields: { count: { code: 'number_too_large' } }
    })
    expect(mocks.render).not.toHaveBeenCalled()
  })
})
