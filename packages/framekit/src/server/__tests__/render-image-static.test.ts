// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { ImageRenderRuntimeConfig } from '@/server/config'
import { renderTemplateImage } from '@/server/render-image'
import type { ResolvedRenderPayload } from '@/types'

const mocks = vi.hoisted(() => ({ createContext: vi.fn() }))

vi.mock('@/server/browser', () => ({ acquireRender: async () => () => undefined, createRenderContext: mocks.createContext }))
vi.mock('@/server/render-job', () => ({
  createRenderJob: () => ({ id: 'a'.repeat(64), token: 'b'.repeat(64) }),
  deleteRenderJob: () => undefined
}))

const config: ImageRenderRuntimeConfig = {
  internalOrigin: new URL('http://127.0.0.1'),
  allowedImageHosts: new Set(),
  maxConcurrentRenders: 1,
  renderTimeoutMs: 30_000
}
const payload = { template: 'card', variant: 'default', data: {}, assets: {}, width: 1200, height: 630 } as ResolvedRenderPayload
const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
const root = '<div data-framekit-render-root><p>Artwork</p></div>'

type RenderState = (staticRender: boolean) => unknown

// The render-state reader runs against this document, standing in for the loaded render page.
function fakeBrowser (html: string) {
  document.body.innerHTML = html
  const order: string[] = []
  const frame = {}
  const cdp = { send: vi.fn(async (...[method]: [method: string, params?: unknown]) => { order.push(method); return {} }) }
  const page = {
    mainFrame: () => frame,
    viewportSize: () => ({ width: payload.width, height: payload.height }),
    setDefaultTimeout: () => undefined,
    setDefaultNavigationTimeout: () => undefined,
    goto: async () => { order.push('goto'); return { status: () => 200 } },
    waitForFunction: async (readState: RenderState, staticRender: boolean) => ({ jsonValue: async () => readState(staticRender) }),
    evaluate: async (pageFunction: RenderState, staticRender?: unknown) => staticRender === true ? pageFunction(true) : undefined,
    locator: () => ({ count: async () => 1, screenshot: async () => png }),
    addStyleTag: async () => undefined,
    on: () => undefined,
    close: async () => undefined
  }
  const context = {
    newCDPSession: async () => cdp,
    newPage: async () => page,
    route: vi.fn(),
    routeWebSocket: async () => undefined,
    on: () => undefined,
    close: async () => undefined
  }
  mocks.createContext.mockResolvedValue(context)
  return { cdp, context, frame, order }
}

beforeEach(() => {
  mocks.createContext.mockReset()
})

describe('renderTemplateImage render modes', () => {
  it.each([
    ['static', true],
    ['dynamic', false]
  ] as const)('blocks page scripts only in %s mode', async (renderMode, blocksScripts) => {
    const html = `<main data-framekit-render-state="ready" data-framekit-render-mode="static">${root}</main>`
    const { cdp, context, frame, order } = fakeBrowser(html)

    await expect(renderTemplateImage({ payload, config, renderMode })).resolves.toEqual(png)

    const handler = context.route.mock.calls[0][1]
    const route = (resourceType: string, url: string) => ({
      request: () => ({ url: () => url, method: () => 'GET', headers: () => ({}), isNavigationRequest: () => false, frame: () => frame, resourceType: () => resourceType }),
      continue: vi.fn(async () => undefined),
      abort: vi.fn(async () => undefined)
    })
    const script = route('script', 'http://127.0.0.1/_next/static/chunks/main.js')
    const stylesheet = route('stylesheet', 'http://127.0.0.1/_next/static/css/app.css')
    await handler(script)
    await handler(stylesheet)

    expect(script.abort).toHaveBeenCalledTimes(blocksScripts ? 1 : 0)
    expect(script.continue).toHaveBeenCalledTimes(blocksScripts ? 0 : 1)
    expect(stylesheet.continue).toHaveBeenCalledOnce()
    if (blocksScripts) {
      expect(cdp.send).toHaveBeenCalledWith('Network.setBlockedURLs', { urls: expect.arrayContaining(['*.js', '*.mjs']) })
      expect(order.indexOf('Network.setBlockedURLs')).toBeLessThan(order.indexOf('goto'))
    } else {
      expect(cdp.send).not.toHaveBeenCalledWith('Network.setBlockedURLs', expect.anything())
    }
  })

  it('captures a static page whose Suspense boundaries completed on the server', async () => {
    fakeBrowser(`<main data-framekit-render-state="ready" data-framekit-render-mode="static"><!--$-->${root}<!--/$--></main>`)

    await expect(renderTemplateImage({ payload, config, renderMode: 'static' })).resolves.toEqual(png)
  })

  it.each([
    ['without the static marker', `<main data-framekit-render-state="ready">${root}</main>`, 'Render page did not render the static template on the server'],
    ['with a failed Suspense boundary', `<main data-framekit-render-state="ready" data-framekit-render-mode="static"><!--$!-->${root}<!--/$--></main>`, 'Static template did not finish rendering on the server'],
    ['with a pending Suspense boundary', `<main data-framekit-render-state="ready" data-framekit-render-mode="static"><!--$?-->${root}<!--/$--></main>`, 'Static template did not finish rendering on the server']
  ])('rejects a static page %s', async (_name, html, message) => {
    fakeBrowser(html)

    await expect(renderTemplateImage({ payload, config, renderMode: 'static' })).rejects.toMatchObject({ code: 'render_failed', message })
  })
})
