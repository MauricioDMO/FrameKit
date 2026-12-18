import v8 from 'node:v8'
import vm from 'node:vm'

import { chromium, type Browser, type BrowserContext } from 'playwright-core'

import type { ResolvedRenderPayload } from '@/types'
import type { ImageRenderRuntimeConfig } from './config'
import { ImageRenderError } from './errors'

const browserStateSymbol = Symbol.for('framekit.server.browser')
// Chromium holds ~150 MB while idle; relaunching after a quiet minute costs well under a second.
export const browserIdleTimeoutMs = 60_000
// Chromium's memory scales with the viewport; 4 MP strips cut its peak ~40% on large canvases
// while full HD and square social formats still fit in a single capture.
export const maxViewportPixels = 4_194_304

interface RenderWaiter {
  grant: () => void
}

interface BrowserManagerState {
  browser: Browser | null
  launching: Promise<Browser> | null
  closing: Promise<void> | null
  activeRenders: number
  waiting?: RenderWaiter[]
  idleTimeoutMs?: number
  idleTimer?: ReturnType<typeof setTimeout>
}

let forcedGarbageCollection: (() => void) | null | undefined

// Without allocation pressure V8 may postpone the major GC that frees large render buffers
// (screenshots, PNGs), leaving the idle server ~100 MB larger than it needs to be.
function collectGarbage (): void {
  if (forcedGarbageCollection === undefined) {
    const exposed = (globalThis as { gc?: () => void }).gc
    forcedGarbageCollection = typeof exposed === 'function' ? exposed : null
    if (forcedGarbageCollection === null) {
      try {
        v8.setFlagsFromString('--expose-gc')
        forcedGarbageCollection = vm.runInNewContext('gc') as () => void
      } catch {
        forcedGarbageCollection = null
      }
    }
  }
  forcedGarbageCollection?.()
}

function clearIdleTimer (state: BrowserManagerState): void {
  if (state.idleTimer === undefined) return
  clearTimeout(state.idleTimer)
  state.idleTimer = undefined
}

function scheduleIdleClose (state: BrowserManagerState): void {
  clearIdleTimer(state)
  state.idleTimer = setTimeout(() => {
    state.idleTimer = undefined
    if (state.activeRenders !== 0) return
    closeBrowser().catch(() => undefined).finally(() => {
      if (state.activeRenders === 0) collectGarbage()
    })
  }, state.idleTimeoutMs ?? browserIdleTimeoutMs)
  state.idleTimer.unref?.()
}

function getBrowserState (): BrowserManagerState {
  const globalState = globalThis as typeof globalThis & {
    [browserStateSymbol]?: BrowserManagerState
  }

  if (globalState[browserStateSymbol] === undefined) {
    globalState[browserStateSymbol] = {
      browser: null,
      launching: null,
      closing: null,
      activeRenders: 0
    }
  }

  return globalState[browserStateSymbol]
}

function createLease (state: BrowserManagerState): () => void {
  let released = false

  return () => {
    if (released) return
    released = true
    const next = state.waiting?.shift()
    // Hand the slot straight to the oldest waiter so newcomers cannot overtake the queue.
    if (next !== undefined) {
      next.grant()
      return
    }
    state.activeRenders -= 1
    if (state.activeRenders === 0) scheduleIdleClose(state)
  }
}

function capacityExhausted (): ImageRenderError {
  return new ImageRenderError({
    code: 'render_capacity_exhausted',
    message: 'Maximum concurrent image renders exceeded'
  })
}

/**
 * Reserves a render slot. When every slot is busy the request waits in a FIFO queue of at most
 * `maxQueuedRenders` entries; beyond that, or without a queue, it fails with `render_capacity_exhausted`.
 * Aborting `signal` leaves the queue and rejects with the signal's reason.
 */
export async function acquireRender (config: ImageRenderRuntimeConfig, signal?: AbortSignal): Promise<() => void> {
  const state = getBrowserState()
  state.waiting ??= []
  state.idleTimeoutMs = config.browserIdleTimeoutMs ?? browserIdleTimeoutMs
  if (signal?.aborted) throw signal.reason

  if (state.activeRenders < config.maxConcurrentRenders && state.waiting.length === 0) {
    clearIdleTimer(state)
    state.activeRenders += 1
    return createLease(state)
  }
  if (state.waiting.length >= (config.maxQueuedRenders ?? 0)) throw capacityExhausted()

  const waiting = state.waiting
  await new Promise<void>((resolve, reject) => {
    const onAbort = (): void => {
      const index = waiting.indexOf(waiter)
      if (index !== -1) waiting.splice(index, 1)
      reject(signal?.reason)
    }
    const waiter: RenderWaiter = {
      grant: () => {
        signal?.removeEventListener('abort', onAbort)
        resolve()
      }
    }
    waiting.push(waiter)
    signal?.addEventListener('abort', onAbort, { once: true })
  })
  return createLease(state)
}

export async function getBrowser (timeout?: number): Promise<Browser> {
  const state = getBrowserState()
  if (state.closing !== null && state.closing !== undefined) {
    await state.closing
    return getBrowser(timeout)
  }
  if (state.browser !== null && state.browser.isConnected()) return state.browser
  if (state.launching !== null) return state.launching

  const launchPromise = chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
    ...(timeout === undefined ? {} : { timeout })
  }).then(browser => {
    if (state.closing === null || state.closing === undefined) state.browser = browser
    browser.on('disconnected', () => {
      if (state.browser === browser) state.browser = null
    })
    return browser
  }).finally(() => {
    if (state.launching === launchPromise) state.launching = null
  })
  state.launching = launchPromise

  return launchPromise
}

export async function createRenderContext (
  payload: Pick<ResolvedRenderPayload, 'width' | 'height'>,
  timeout?: number
): Promise<BrowserContext> {
  const browser = await getBrowser(timeout)
  const width = Math.min(payload.width, 8192)
  // ponytail: tiled captures change vh/vw layout; isolate raster tiles without resizing the layout viewport if templates need viewport-relative art.
  const context = await browser.newContext({
    viewport: { width, height: Math.min(payload.height, Math.floor(maxViewportPixels / width)) },
    deviceScaleFactor: 1,
    acceptDownloads: false,
    serviceWorkers: 'block'
  })
  if (timeout !== undefined) {
    context.setDefaultTimeout(timeout)
    context.setDefaultNavigationTimeout(timeout)
  }
  return context
}

export async function closeBrowser (): Promise<void> {
  const state = getBrowserState()
  clearIdleTimer(state)
  if (state.closing !== null && state.closing !== undefined) return state.closing

  const launching = state.launching
  const browser = state.browser
  state.browser = null
  const closing = (async () => {
    const launchedBrowser = launching === null ? browser : await launching.catch(() => null)
    if (state.launching === launching) state.launching = null
    if (launchedBrowser !== null) await launchedBrowser.close()
  })().finally(() => {
    state.closing = null
  })
  state.closing = closing
  await closing
}
