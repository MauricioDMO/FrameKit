import { beforeEach, describe, expect, it, vi } from 'vitest'

import { chromium, type Browser } from 'playwright-core'

import type { ImageRenderRuntimeConfig } from '@/server/config'
import { acquireRender, browserIdleTimeoutMs, closeBrowser, maxViewportPixels, createRenderContext, getBrowser } from '@/server/browser'

vi.mock('playwright-core', () => ({
  chromium: { launch: vi.fn() }
}))

const config: ImageRenderRuntimeConfig = {
  internalOrigin: new URL('http://127.0.0.1'),
  allowedImageHosts: new Set(),
  maxConcurrentRenders: 2,
  renderTimeoutMs: 30_000
}

function fakeBrowser (context: object = {}): Browser & { disconnect: () => void } {
  let connected = true
  let disconnected: (() => void) | undefined
  return {
    isConnected: () => connected,
    on: (event: string, listener: () => void) => {
      if (event === 'disconnected') disconnected = listener
      return undefined as never
    },
    close: vi.fn(async () => { connected = false }),
    newContext: vi.fn(async () => context as never),
    disconnect: () => {
      connected = false
      disconnected?.()
    }
  } as unknown as Browser & { disconnect: () => void }
}

beforeEach(async () => {
  await closeBrowser()
  vi.clearAllMocks()
})

describe('browser manager', () => {
  it('shares concurrent cold starts and caches the connected browser', async () => {
    const browser = fakeBrowser()
    let resolveLaunch!: (browser: Browser) => void
    vi.mocked(chromium.launch).mockReturnValue(new Promise(resolve => { resolveLaunch = resolve }))

    const first = getBrowser()
    const second = getBrowser()
    expect(chromium.launch).toHaveBeenCalledTimes(1)
    expect(chromium.launch).toHaveBeenCalledWith({
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage']
    })
    resolveLaunch(browser)

    await expect(first).resolves.toBe(browser)
    await expect(second).resolves.toBe(browser)
    await expect(getBrowser()).resolves.toBe(browser)
  })

  it('clears a disconnected browser and launches again', async () => {
    const first = fakeBrowser()
    const second = fakeBrowser()
    vi.mocked(chromium.launch).mockResolvedValueOnce(first).mockResolvedValueOnce(second)

    await expect(getBrowser()).resolves.toBe(first)
    first.disconnect()
    await expect(getBrowser()).resolves.toBe(second)
    expect(chromium.launch).toHaveBeenCalledTimes(2)
  })

  it('closes an in-flight launch without repopulating state or launching twice', async () => {
    const browser = fakeBrowser()
    let resolveLaunch!: (browser: Browser) => void
    vi.mocked(chromium.launch).mockReturnValue(new Promise(resolve => { resolveLaunch = resolve }))

    const launching = getBrowser()
    const closing = closeBrowser()
    const afterClose = getBrowser()
    expect(chromium.launch).toHaveBeenCalledTimes(1)

    const replacement = fakeBrowser()
    vi.mocked(chromium.launch).mockResolvedValueOnce(replacement)
    resolveLaunch(browser)
    await closing
    await expect(launching).resolves.toBe(browser)
    expect(browser.close).toHaveBeenCalledOnce()

    await expect(afterClose).resolves.toBe(replacement)
    expect(chromium.launch).toHaveBeenCalledTimes(2)
  })

  it('cleans up a failed in-flight launch without rejecting closeBrowser', async () => {
    const error = new Error('launch failed')
    vi.mocked(chromium.launch).mockRejectedValueOnce(error)

    const launching = getBrowser()
    await expect(closeBrowser()).resolves.toBeUndefined()
    await expect(launching).rejects.toBe(error)

    const browser = fakeBrowser()
    vi.mocked(chromium.launch).mockResolvedValue(browser)
    await expect(getBrowser()).resolves.toBe(browser)
    expect(chromium.launch).toHaveBeenCalledTimes(2)
  })

  it('rejects beyond capacity without a queue and releases each lease once', async () => {
    const firstRelease = await acquireRender(config)
    const secondRelease = await acquireRender(config)

    await expect(acquireRender(config)).rejects.toMatchObject({ code: 'render_capacity_exhausted' })
    firstRelease()
    firstRelease()
    const thirdRelease = await acquireRender(config)
    expect(thirdRelease).toBeTypeOf('function')
    thirdRelease()
    secondRelease()
  })

  it('hands released slots to queued renders in FIFO order and rejects beyond the queue', async () => {
    const queued = { ...config, maxConcurrentRenders: 1, maxQueuedRenders: 2 }
    const granted: string[] = []
    const enqueue = (name: string) => acquireRender(queued).then(release => { granted.push(name); return release })
    const releaseActive = await acquireRender(queued)
    const first = enqueue('first')
    const second = enqueue('second')

    await expect(acquireRender(queued)).rejects.toMatchObject({ code: 'render_capacity_exhausted' })
    releaseActive()
    const releaseFirst = await first
    const third = enqueue('third')
    await Promise.resolve()
    expect(granted).toEqual(['first'])

    releaseFirst()
    const releaseSecond = await second
    releaseSecond()
    const releaseThird = await third
    expect(granted).toEqual(['first', 'second', 'third'])
    releaseThird()
  })

  it('removes an aborted waiter from the queue without leaking its slot', async () => {
    const queued = { ...config, maxConcurrentRenders: 1, maxQueuedRenders: 1 }
    const releaseActive = await acquireRender(queued)
    const controller = new AbortController()
    const reason = new Error('caller left')
    const waiting = acquireRender(queued, controller.signal)

    controller.abort(reason)
    await expect(waiting).rejects.toBe(reason)
    const next = acquireRender(queued)
    releaseActive()
    const releaseNext = await next
    releaseNext()
    const releaseLast = await acquireRender(queued)
    releaseLast()
  })

  it('closes the idle browser after the last render and keeps it while renders continue', async () => {
    vi.useFakeTimers()
    try {
      const browser = fakeBrowser()
      vi.mocked(chromium.launch).mockResolvedValue(browser)

      const first = await acquireRender(config)
      await getBrowser()
      first()
      await vi.advanceTimersByTimeAsync(browserIdleTimeoutMs - 1)
      const second = await acquireRender(config)
      await vi.advanceTimersByTimeAsync(browserIdleTimeoutMs)
      expect(browser.close).not.toHaveBeenCalled()

      second()
      await vi.advanceTimersByTimeAsync(browserIdleTimeoutMs)
      expect(browser.close).toHaveBeenCalledOnce()
    } finally {
      vi.useRealTimers()
    }
  })

  it('creates isolated trusted-size contexts without shared headers or persistence', async () => {
    const context = {
      setDefaultTimeout: vi.fn(),
      setDefaultNavigationTimeout: vi.fn()
    }
    const browserWithContext = fakeBrowser(context)
    vi.mocked(chromium.launch).mockResolvedValue(browserWithContext)

    await createRenderContext({ width: 1200, height: 630 }, 1_500)
    expect(chromium.launch).toHaveBeenCalledWith({
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
      timeout: 1_500
    })
    expect(browserWithContext.newContext).toHaveBeenCalledWith({
      viewport: { width: 1200, height: 630 },
      deviceScaleFactor: 1,
      acceptDownloads: false,
      serviceWorkers: 'block'
    })
    expect(context.setDefaultTimeout).toHaveBeenCalledWith(1_500)
    expect(context.setDefaultNavigationTimeout).toHaveBeenCalledWith(1_500)
  })

  it('caps large render viewports so oversized canvases can be captured in tiles', async () => {
    const context = { setDefaultTimeout: vi.fn(), setDefaultNavigationTimeout: vi.fn() }
    const browser = fakeBrowser(context)
    vi.mocked(chromium.launch).mockResolvedValue(browser)

    await createRenderContext({ width: 7874, height: 22047 })
    expect(browser.newContext).toHaveBeenCalledWith(expect.objectContaining({
      viewport: { width: 7874, height: Math.floor(maxViewportPixels / 7874) }
    }))
  })

  it('treats a legacy browser state without closing as open', async () => {
    const globalState = globalThis as typeof globalThis & Record<symbol, unknown>
    globalState[Symbol.for('framekit.server.browser')] = {
      browser: null,
      launching: null,
      activeRenders: 0
    }
    const browser = fakeBrowser()
    vi.mocked(chromium.launch).mockResolvedValue(browser)

    await expect(getBrowser()).resolves.toBe(browser)
    await expect(getBrowser()).resolves.toBe(browser)
    expect(chromium.launch).toHaveBeenCalledOnce()
  })
})
