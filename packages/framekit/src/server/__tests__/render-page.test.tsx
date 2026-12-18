import type { ReactElement } from 'react'
import { renderToString } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { defineTemplate, field } from '@/index'
import { createRenderJob } from '@/server/render-job'
import { createRenderPage, createServerRenderClient } from '@/server/render-page'
import type { ResolvedRenderPayload, TemplateDefinition, TemplateRegistryEntry, TemplateRenderMode } from '@/types'

const pageMocks = vi.hoisted(() => {
  const notFoundError = new Error('NEXT_NOT_FOUND')
  const state = { requestHeaders: new Headers() }

  return {
    state,
    headers: vi.fn(async () => state.requestHeaders),
    notFound: vi.fn(() => {
      throw notFoundError
    }),
    notFoundError
  }
})

vi.mock('next/headers', () => ({ headers: pageMocks.headers }))
vi.mock('next/navigation', () => ({ notFound: pageMocks.notFound }))

const payload: ResolvedRenderPayload = {
  template: 'render-page/test',
  variant: 'default',
  data: { title: 'Private render payload' },
  assets: { common: {}, variants: { default: {} } },
  width: 320,
  height: 180
}

interface RenderClientProps {
  payload: ResolvedRenderPayload
}

function RenderClient ({ payload }: RenderClientProps) {
  return <div data-template={payload.template} />
}

const RenderPage = createRenderPage(RenderClient)

function setRenderToken (token?: string): void {
  pageMocks.state.requestHeaders = token === undefined
    ? new Headers()
    : new Headers({ 'x-framekit-render-token': token })
}

async function renderPage (id: string) {
  return RenderPage({ params: Promise.resolve({ id }) })
}

beforeEach(() => {
  pageMocks.state.requestHeaders = new Headers()
  pageMocks.headers.mockClear()
  pageMocks.notFound.mockClear()
})

describe('private render page helper', () => {
  it('uses one notFound path for missing, malformed, expired, and wrong credentials', async () => {
    const validJob = createRenderJob(payload)
    const expiredJob = createRenderJob(payload, { now: () => 0 })
    const wrongToken = validJob.token === '0'.repeat(64) ? '1'.repeat(64) : '0'.repeat(64)
    const cases = [
      { id: validJob.id },
      { id: 'malformed-id', token: validJob.token },
      { id: validJob.id, token: 'malformed-token' },
      { id: expiredJob.id, token: expiredJob.token },
      { id: validJob.id, token: wrongToken }
    ]

    for (const testCase of cases) {
      setRenderToken(testCase.token)
      await expect(renderPage(testCase.id)).rejects.toBe(pageMocks.notFoundError)
    }

    expect(pageMocks.headers).toHaveBeenCalledTimes(cases.length)
    expect(pageMocks.notFound).toHaveBeenCalledTimes(cases.length)
  })

  it('passes only the resolved payload to the client', async () => {
    const job = createRenderJob(payload)
    setRenderToken(job.token)

    const element = await renderPage(job.id) as ReactElement
    const props = element.props as Record<string, unknown>

    expect(Object.keys(props)).toEqual(['payload'])
    expect(props.payload).toBe(payload)
    expect(props).not.toHaveProperty('token')
    expect(props).not.toHaveProperty('createdAt')
    expect(props).not.toHaveProperty('expiresAt')
    expect(pageMocks.headers).toHaveBeenCalledOnce()
    expect(pageMocks.notFound).not.toHaveBeenCalled()
  })

  it('does not accept a Studio session cookie for private rendering', async () => {
    const job = createRenderJob(payload)
    pageMocks.state.requestHeaders = new Headers({ cookie: 'framekit_session=valid-session' })

    await expect(renderPage(job.id)).rejects.toBe(pageMocks.notFoundError)
    expect(pageMocks.notFound).toHaveBeenCalledOnce()
  })
})

describe('server render client', () => {
  function serverTemplate (renderMode: TemplateRenderMode | undefined, render: (title: string) => string = (title) => title) {
    return defineTemplate({
      meta: { title: 'Server render test' },
      width: 320,
      height: 180,
      fields: { title: field.text({ label: 'Title' }) },
      content: { en: { title: 'Default' } },
      variants: { default: 'en' },
      renderMode,
      render: ({ data }) => <h1>{render(data.title)}</h1>
    })
  }

  const staticPayload: ResolvedRenderPayload = {
    template: 'render-page/static',
    variant: 'en',
    data: { title: 'Rendered on the server' },
    assets: { common: {}, variants: { en: {} } },
    width: 320,
    height: 180
  }

  const BrowserRenderClient = vi.fn(({ payload }: RenderClientProps) => <div data-browser={payload.template} />)

  function clientFor (definition: TemplateDefinition) {
    const entry = { slug: staticPayload.template, load: async () => ({ default: definition }) } as TemplateRegistryEntry
    return createServerRenderClient([entry], BrowserRenderClient)
  }

  it('renders a static template on the server without the browser client', async () => {
    const element = await clientFor(serverTemplate('static'))({ payload: staticPayload })
    const html = renderToString(element)

    expect(html).toMatch(/^<main data-framekit-render-state="ready" data-framekit-render-mode="static"><div data-framekit-render-root[^>]*style="width:320px;height:180px"><h1>Rendered on the server<\/h1><\/div><\/main>$/)
    expect(BrowserRenderClient).not.toHaveBeenCalled()
  })

  it.each(['dynamic', undefined] as const)('hands a %s template to the browser client', async (renderMode) => {
    const element = await clientFor(serverTemplate(renderMode))({ payload: staticPayload }) as ReactElement<RenderClientProps>

    expect(element.type).toBe(BrowserRenderClient)
    expect(element.props.payload).toBe(staticPayload)
  })

  it.each([
    ['dimensions', { width: 321 }],
    ['inherited variant name', { variant: 'toString' }]
  ])('reports a job that does not match the static definition %s', async (_name, changes) => {
    const element = await clientFor(serverTemplate('static'))({ payload: { ...staticPayload, ...changes } })

    expect(renderToString(element)).toBe('<main data-framekit-render-state="error" data-framekit-render-error="job_definition_mismatch"></main>')
  })

  it('lets a static render error fail the page instead of falling back to the browser', async () => {
    const definition = serverTemplate('static', () => { throw new Error('static render exploded') })
    const element = await clientFor(definition)({ payload: staticPayload })

    expect(() => renderToString(element)).toThrow('static render exploded')
    expect(BrowserRenderClient).not.toHaveBeenCalled()
  })
})
