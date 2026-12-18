import { Buffer } from 'node:buffer'

import type { BrowserContext, CDPSession, Page } from 'playwright-core'
import sharp from 'sharp'

import type { ResolvedRenderPayload, TemplateRenderMode } from '@/types'
import type { ImageRenderRuntimeConfig } from './config'
import { ImageRenderError } from './errors'
import { createRenderJob, deleteRenderJob } from './render-job'
import { acquireRender, createRenderContext } from './browser'
import { renderInputPathPrefix, type RenderInputImages } from './image-input'

// Each render composites unique buffers, so libvips' operation cache only retains memory.
sharp.cache(false)

const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])

function failure (message: string, cause?: unknown): ImageRenderError {
  return new ImageRenderError({ code: 'render_failed', message, cause })
}

function isImageRenderError (error: unknown): error is ImageRenderError {
  return error instanceof ImageRenderError
}

function isAllowedRequest (url: string, internalOrigin: URL): boolean {
  if (/^data:/i.test(url)) return true
  try {
    const parsed = new URL(url)
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.origin === internalOrigin.origin
  } catch {
    return false
  }
}

function isDevHmrWebSocket (url: string, internalOrigin: URL): boolean {
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'ws:' &&
      parsed.hostname === internalOrigin.hostname &&
      parsed.port === internalOrigin.port &&
      parsed.username === '' &&
      parsed.password === '' &&
      parsed.pathname === '/_next/hmr'
  } catch {
    return false
  }
}

function findInputImage (url: string, internalOrigin: URL, inputImages: RenderInputImages | undefined) {
  if (inputImages === undefined || inputImages.size === 0) return undefined
  try {
    const parsed = new URL(url)
    if (parsed.origin !== internalOrigin.origin || parsed.search !== '' || !parsed.pathname.startsWith(renderInputPathPrefix)) return undefined
    return inputImages.get(parsed.pathname)
  } catch {
    return undefined
  }
}

export type RenderPhase = 'queue' | 'browser' | 'load' | 'ready' | 'settle' | 'capture' | 'encode'

/** Milliseconds spent in each render phase, filled in as the render progresses. */
export type RenderTimings = Partial<Record<RenderPhase, number>>

function isPng (bytes: Buffer): boolean {
  return bytes.length >= pngSignature.length && pngSignature.every((byte, index) => bytes[index] === byte)
}

function isJpeg (bytes: Buffer): boolean {
  return bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xd8
}

export interface RenderRegion {
  x: number
  y: number
  width: number
  height: number
}

/**
 * Low-resolution JPEG capture in one screenshot: Chromium rasterizes the clip at `scale`, so cost
 * and memory follow the output size instead of the canvas size. The layout viewport is the same as
 * a full render, so the preview matches the exported composition.
 */
export interface RenderPreviewOptions {
  /** Output pixels per template pixel, in (0, 1]. */
  scale: number
  /** Area of the canvas to capture, in template pixels; defaults to the whole canvas. */
  region?: RenderRegion
  /** JPEG quality from 1 to 100; defaults to 70. */
  quality?: number
}

function isRegionInside (region: RenderRegion, width: number, height: number): boolean {
  return [region.x, region.y, region.width, region.height].every(Number.isSafeInteger) &&
    region.x >= 0 && region.y >= 0 && region.width >= 1 && region.height >= 1 &&
    region.x + region.width <= width && region.y + region.height <= height
}

function resolvePreview (preview: RenderPreviewOptions, width: number, height: number): Required<RenderPreviewOptions> {
  const region = preview.region ?? { x: 0, y: 0, width, height }
  const quality = preview.quality ?? 70
  if (
    !(preview.scale > 0 && preview.scale <= 1) ||
    !isRegionInside(region, width, height) ||
    !(Number.isInteger(quality) && quality >= 1 && quality <= 100)
  ) {
    throw failure('Invalid preview options')
  }
  return { scale: preview.scale, region, quality }
}

export async function renderTemplateImage (options: {
  payload: ResolvedRenderPayload
  config: ImageRenderRuntimeConfig
  signal?: AbortSignal
  /** Raster inputs referenced by render-input paths in the payload (see `prepareRenderInputs`). */
  inputImages?: RenderInputImages
  /** Receives per-phase durations; useful for `Server-Timing` headers and benchmarks. */
  timings?: RenderTimings
  /**
   * The template's `renderMode`. `'static'` expects the render page to be rendered on the server
   * (see `createServerRenderClient`) and blocks every script it references. Defaults to `'dynamic'`.
   */
  renderMode?: TemplateRenderMode
  /** Returns a scaled-down JPEG instead of the full-resolution PNG. */
  preview?: RenderPreviewOptions
}): Promise<Buffer> {
  const staticRender = options.renderMode === 'static'
  const { width, height } = options.payload
  const preview = options.preview === undefined ? undefined : resolvePreview(options.preview, width, height)

  let release: (() => void) | undefined
  let job: ReturnType<typeof createRenderJob> | undefined
  let renderUrl: string | undefined
  const controller = new AbortController()
  let deadline = false
  let context: BrowserContext | undefined
  let page: Page | undefined
  let closing: Promise<void> | undefined

  const closeActive = (): Promise<void> => {
    if (closing !== undefined) return closing
    closing = (async () => {
      await page?.close().catch(() => undefined)
      await context?.close().catch(() => undefined)
    })()
    return closing
  }

  const onCallerAbort = (): void => controller.abort()
  const abortError = (): ImageRenderError => deadline
    ? new ImageRenderError({ code: 'render_timeout', message: 'Image render timed out' })
    : failure('Image render aborted')

  if (options.signal?.aborted) throw abortError()

  options.signal?.addEventListener('abort', onCallerAbort, { once: true })
  const timer = setTimeout(() => {
    deadline = true
    controller.abort()
  }, options.config.renderTimeoutMs)
  controller.signal.addEventListener('abort', () => { closeActive().catch(() => undefined) }, { once: true })

  const wait = async <T> (promise: Promise<T>): Promise<T> => {
    if (controller.signal.aborted) throw abortError()
    return await Promise.race([
      promise,
      new Promise<never>((_resolve, reject) => {
        controller.signal.addEventListener('abort', () => reject(abortError()), { once: true })
      })
    ])
  }

  let phaseStarted = performance.now()
  const endPhase = (phase: RenderPhase): void => {
    const now = performance.now()
    if (options.timings !== undefined) options.timings[phase] = Math.round(now - phaseStarted)
    phaseStarted = now
  }

  try {
    release = await acquireRender(options.config, controller.signal)
    endPhase('queue')
    const createdJob = createRenderJob(options.payload)
    job = createdJob
    const privateRenderUrl = new URL(`/framekit/render/${encodeURIComponent(createdJob.id)}`, options.config.internalOrigin).toString()
    renderUrl = privateRenderUrl

    const contextPromise = createRenderContext(options.payload, options.config.renderTimeoutMs)
    contextPromise.then(value => {
      if (controller.signal.aborted) value.close().catch(() => undefined)
    }).catch(() => undefined)
    context = await wait(contextPromise)
    await wait(context.routeWebSocket('**/*', websocket => {
      if (isDevHmrWebSocket(websocket.url(), options.config.internalOrigin)) {
        websocket.connectToServer()
        return
      }

      websocket.close()
    }))
    const pagePromise = context.newPage()
    pagePromise.then(value => {
      if (controller.signal.aborted) value.close().catch(() => undefined)
    }).catch(() => undefined)
    page = await wait(pagePromise)
    endPhase('browser')
    page.setDefaultTimeout(options.config.renderTimeoutMs)
    page.setDefaultNavigationTimeout(options.config.renderTimeoutMs)
    const primaryPage = page

    await wait(context.route('**/*', async route => {
      const request = route.request()
      const requestUrl = request.url()
      const navigation = request.isNavigationRequest()
      if (navigation && (requestUrl !== renderUrl || request.frame() !== primaryPage.mainFrame())) {
        await route.abort()
        return
      }
      // A static page is complete as served: skipping the Next.js bundle avoids hydration.
      if (staticRender && request.resourceType() === 'script') {
        await route.abort()
        return
      }
      const inputImage = navigation || request.method() !== 'GET'
        ? undefined
        : findInputImage(requestUrl, options.config.internalOrigin, options.inputImages)
      if (inputImage !== undefined) {
        await route.fulfill({ status: 200, contentType: inputImage.mimeType, headers: { 'cache-control': 'no-store' }, body: inputImage.bytes })
        return
      }
      if (!isAllowedRequest(requestUrl, options.config.internalOrigin)) {
        await route.abort()
        return
      }
      if (navigation && requestUrl === renderUrl && request.method() === 'GET') {
        await route.continue({ headers: { ...request.headers(), 'x-framekit-render-token': createdJob.token } })
        return
      }
      await route.continue()
    }))
    context.on('page', popup => { popup.close().catch(() => undefined) })
    page.on('download', download => { download.cancel().catch(() => undefined) })

    let cdp: CDPSession | undefined
    if (staticRender) {
      // Failing script URLs inside the browser skips Chromium's scheduling of low-priority async
      // scripts and the round trip to the route handler, which stalled the load by up to ~100 ms.
      // The route handler still aborts any script these patterns miss.
      cdp = await wait(context.newCDPSession(page))
      await wait(cdp.send('Network.enable'))
      await wait(cdp.send('Network.setBlockedURLs', { urls: ['*.js', '*.js?*', '*.mjs', '*.mjs?*'] }))
    }

    const response = await wait(page.goto(renderUrl, { waitUntil: 'load' }))
    const status = response?.status()
    if (status === undefined || status < 200 || status >= 300) throw failure(`Render page returned HTTP ${status ?? 'unknown'}`)
    endPhase('load')

    const readRenderState = (staticRender: boolean) => {
      if (document.querySelector('[data-framekit-render-state="error"]')) return 'error'
      const ready = document.querySelector('[data-framekit-render-state="ready"]')
      if (!staticRender) return ready ? 'ready' : undefined
      if (!ready || ready.getAttribute('data-framekit-render-mode') !== 'static') return 'not_static'
      // React marks a Suspense boundary that failed on the server with <!--$!--> and an unfinished one with <!--$?-->.
      const comments = document.createTreeWalker(ready, NodeFilter.SHOW_COMMENT)
      while (comments.nextNode()) {
        const marker = comments.currentNode.nodeValue
        if (marker === '$!' || marker === '$?') return 'incomplete'
      }
      return 'ready'
    }
    // A static page is complete once loaded, so one read replaces polling for the client's ready marker.
    const state = staticRender
      ? await wait(page.evaluate(readRenderState, true))
      : await (await wait(page.waitForFunction(readRenderState, false))).jsonValue()
    if (state === 'error') {
      throw failure('Render page reported an error')
    }
    if (state === 'not_static') throw failure('Render page did not render the static template on the server')
    if (state === 'incomplete') throw failure('Static template did not finish rendering on the server')
    endPhase('ready')

    const root = page.locator('[data-framekit-render-root]')
    if (await wait(root.count()) !== 1) throw failure('Render page must contain exactly one render root')
    await wait(page.evaluate(async () => {
      await document.fonts.ready
      const root = document.querySelector('[data-framekit-render-root]')
      if (!root) {
        throw new Error('Render root is missing')
      }
      for (const image of root.querySelectorAll('img')) {
        if (!image.complete) {
          await new Promise<void>((resolve, reject) => {
            image.addEventListener('load', () => resolve(), { once: true })
            image.addEventListener('error', () => reject(new Error('Image failed to load')), { once: true })
          })
        }
        if (image.decode) {
          await image.decode()
        }
        if (image.naturalWidth === 0 || image.naturalHeight === 0) {
          throw new Error('Image has no dimensions')
        }
      }
      await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
      for (const animation of document.getAnimations()) animation.cancel()
    }))
    await wait(page.addStyleTag({ content: '*, *::before, *::after { animation: none !important; transition: none !important; }' }))
    const viewport = page.viewportSize()
    if (viewport === null) throw failure('Render viewport is missing')
    endPhase('settle')

    if (preview !== undefined) {
      const region = preview.region
      const cdp = await wait(context.newCDPSession(page))
      const origin = await wait(page.evaluate(({ x, y }) => {
        const root = document.querySelector('[data-framekit-render-root]')
        if (!root) throw new Error('Render root is missing')
        const rect = root.getBoundingClientRect()
        return { x: rect.left + window.scrollX + x, y: rect.top + window.scrollY + y }
      }, { x: region.x, y: region.y }))
      // A scaled clip beyond the viewport is rasterized once at output size: no tiles, no full-size bitmap.
      const { data } = await wait(cdp.send('Page.captureScreenshot', {
        format: 'jpeg',
        quality: preview.quality,
        clip: { ...origin, width: region.width, height: region.height, scale: preview.scale },
        captureBeyondViewport: true,
        optimizeForSpeed: true
      }))
      const bytes = Buffer.from(data, 'base64')
      if (!isJpeg(bytes)) throw failure('Render screenshot is not a JPEG')
      endPhase('capture')
      return bytes
    }

    if (width === viewport.width && height === viewport.height) {
      const bytes = Buffer.from(await wait(root.screenshot({ type: 'png' })))
      if (!isPng(bytes)) throw failure('Render screenshot is not a PNG')
      endPhase('capture')
      return bytes
    }

    // Tiles use Chromium's fast, lossless PNG settings (3x faster on large canvases)
    // because sharp re-encodes the joined image once at the end.
    const tileSession = cdp ?? await wait(context.newCDPSession(page))
    const tiles: Buffer[] = []
    let columns = 0
    for (let top = 0; top < height; top += viewport.height) {
      columns = 0
      for (let left = 0; left < width; left += viewport.width) {
        columns += 1
        const origin = await wait(page.evaluate(({ left, top }) => {
          const root = document.querySelector('[data-framekit-render-root]')
          if (!root) throw new Error('Render root is missing')
          const rect = root.getBoundingClientRect()
          const x = rect.left + window.scrollX + left
          const y = rect.top + window.scrollY + top
          window.scrollTo({ left: x, top: y, behavior: 'instant' })
          return { x, y }
        }, { left, top }))
        const { data } = await wait(tileSession.send('Page.captureScreenshot', {
          format: 'png',
          clip: { ...origin, width: Math.min(viewport.width, width - left), height: Math.min(viewport.height, height - top), scale: 1 },
          optimizeForSpeed: true
        }))
        const tile = Buffer.from(data, 'base64')
        if (!isPng(tile)) throw failure('Render screenshot is not a PNG')
        tiles.push(tile)
      }
    }

    endPhase('capture')

    // Edge tiles are smaller; join pads their cells, so crop back to the canvas size.
    const joined = await wait(sharp(tiles, { join: { across: columns, halign: 'left', valign: 'top' } })
      .extract({ left: 0, top: 0, width, height })
      .png()
      .toBuffer())
    endPhase('encode')
    return joined
  } catch (error) {
    if (isImageRenderError(error)) throw error
    if (controller.signal.aborted) throw abortError()
    throw failure('Image render failed', error)
  } finally {
    clearTimeout(timer)
    options.signal?.removeEventListener('abort', onCallerAbort)
    await closeActive()
    if (job !== undefined) deleteRenderJob(job.id)
    release?.()
  }
}
