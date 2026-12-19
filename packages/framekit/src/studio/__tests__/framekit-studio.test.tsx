// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { defineTemplate, field } from '@/index'
import type { TemplateDefinition, TemplateRegistryEntry } from '@/types'
import type { StudioUser } from '@/studio/types'

import { FrameKitStudio } from '@/studio/framekit-studio'
import { FrameKitLocaleProvider } from '@/studio/i18n/locale-provider'
import { frameKitMessages } from '@/studio/i18n/messages'

vi.mock('next/link', () => ({
  default: ({ children, href, ...props }: React.PropsWithChildren<{ href: string }>) => <a href={href} {...props}>{children}</a>
}))

const route = vi.hoisted(() => ({ params: {} as { slug?: string[] }, pathname: '/editor' }))
const router = vi.hoisted(() => ({ replace: vi.fn() }))
const normalUser: StudioUser = { id: 'user-1', username: 'owner', role: 'user' }

vi.mock('next/navigation', () => ({
  useParams: () => route.params,
  usePathname: () => route.pathname,
  useRouter: () => router
}))

const initialLocalStorage = new Map<string, string>()
for (let index = 0; index < localStorage.length; index += 1) {
  const key = localStorage.key(index)
  const value = key === null ? null : localStorage.getItem(key)
  if (key !== null && value !== null) initialLocalStorage.set(key, value)
}

const initialDocumentAttributes = Array.from(document.documentElement.attributes).map(({ name, value }) => [name, value] as const)
const initialCookies = document.cookie

function clearCookies () {
  for (const cookie of document.cookie.split('; ')) {
    const name = cookie.split('=', 1)[0]
    if (name) document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`
  }
}

function restoreBrowserState () {
  localStorage.clear()
  for (const [key, value] of initialLocalStorage) localStorage.setItem(key, value)

  for (const attribute of Array.from(document.documentElement.attributes)) document.documentElement.removeAttribute(attribute.name)
  for (const [name, value] of initialDocumentAttributes) document.documentElement.setAttribute(name, value)

  clearCookies()
  for (const cookie of initialCookies.split('; ')) {
    if (cookie) document.cookie = `${cookie}; path=/`
  }
}

beforeEach(restoreBrowserState)
afterEach(() => {
  cleanup()
  route.params = {}
  route.pathname = '/editor'
  router.replace.mockReset()
  vi.unstubAllGlobals()
  restoreBrowserState()
})

function createTemplateEntry ({ slug = 'social/campaign', width = 100, height = 80, meta = { title: 'Registry title', description: 'Functional description', marketingDescription: 'Marketing goal', tags: ['social', 'launch'] }, onRender }: { slug?: string, width?: number, height?: number, meta?: TemplateRegistryEntry['meta'], onRender?: (props: Parameters<TemplateDefinition['render']>[0]) => void } = {}) {
  const definition = defineTemplate({
    meta: { title: 'Loaded definition title' },
    width: 100,
    height: 80,
    fields: { title: field.text({ label: 'Title' }) },
    content: { moon: { title: 'Moon title' }, fjord: { title: 'Fjord title' } },
    variants: { default: 'moon', labels: { moon: 'Moon', fjord: 'Fjord' } },
    render: (props) => {
      onRender?.(props)
      return <span>{props.data.title}</span>
    }
  })

  return {
    slug,
    segments: slug.split('/'),
    meta,
    width,
    height,
    variants: definition.variants,
    variantKeys: Object.keys(definition.content),
    assets: { common: {}, variants: {} },
    load: vi.fn(async () => ({ default: definition }))
  } satisfies TemplateRegistryEntry
}

function createBrandEntry ({ slug = 'communication/hero', title = 'Hero', description = 'A hero component.' }: { slug?: string, title?: string, description?: string } = {}) {
  const preview = vi.fn(() => <span>Brand preview</span>)
  const brand = {
    slug,
    title,
    segments: slug.split('/'),
    description,
    load: vi.fn(async () => ({ default: preview }))
  }
  return { brand, preview }
}

function deferred<T> (): { promise: Promise<T>, resolve: (value: T | PromiseLike<T>) => void } {
  let resolve!: (value: T | PromiseLike<T>) => void
  const promise = new Promise<T>((_resolve) => {
    resolve = _resolve
  })
  return { promise, resolve }
}

describe('FrameKitStudio empty state', () => {
  it('shows the exact initial template state without a selected slug', () => {
    render(
      <FrameKitLocaleProvider initialLocale="en">
        <FrameKitStudio templates={[]} />
      </FrameKitLocaleProvider>
    )

    expect(screen.getByRole('heading', { name: 'Select a template' }).textContent).toBe('Select a template')
    expect(screen.getByText('Canvas ready').textContent).toBe('Canvas ready')
    expect(screen.getByText('Choose a format from the navigation to edit its content and export it as a PNG.').textContent).toBe('Choose a format from the navigation to edit its content and export it as a PNG.')
    expect(screen.getByText('No templates are available.').textContent).toBe('No templates are available.')
  })
})

describe('FrameKitStudio integration', () => {
  it('renders the editor without a user', async () => {
    route.pathname = '/editor/social/campaign'
    route.params = { slug: ['social', 'campaign'] }
    const entry = createTemplateEntry()

    render(
      <FrameKitLocaleProvider initialLocale="en">
        <FrameKitStudio templates={[entry]} />
      </FrameKitLocaleProvider>
    )

    await waitFor(() => expect(screen.getByRole('heading', { name: 'Registry title' })).toBeTruthy())
  })

  it('shows the exact initial brand state without a selected slug', () => {
    route.pathname = '/brand'

    render(
      <FrameKitLocaleProvider initialLocale="en">
        <FrameKitStudio templates={[]} brands={[]} />
      </FrameKitLocaleProvider>
    )

    expect(screen.getByRole('heading', { name: 'Select a component' }).textContent).toBe('Select a component')
    expect(screen.getByText('Choose a brand component to view its preview and learn its purpose.').textContent).toBe('Choose a brand component to view its preview and learn its purpose.')
    expect(screen.getByText('No brand components are available.').textContent).toBe('No brand components are available.')
  })

  it('does not render authenticated settings without a user', () => {
    route.pathname = '/settings'

    render(
      <FrameKitLocaleProvider initialLocale="en">
        <FrameKitStudio templates={[]} />
      </FrameKitLocaleProvider>
    )

    expect(screen.queryByRole('heading', { name: frameKitMessages.en.settings.title })).toBeNull()
    expect(screen.queryByRole('heading', { name: frameKitMessages.en.settings.account.title })).toBeNull()
    expect(screen.queryByRole('heading', { name: frameKitMessages.en.settings.tokens.title })).toBeNull()
    expect(screen.queryByRole('heading', { name: frameKitMessages.en.settings.users.title })).toBeNull()
    expect(screen.queryByText(frameKitMessages.en.settings.account.sessionRequired)).toBeNull()
    expect(router.replace).not.toHaveBeenCalled()
  })

  it('renders authenticated settings through FrameKitStudio', async () => {
    route.pathname = '/settings/account'
    const fetchMock = vi.fn(async () => new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } }))
    vi.stubGlobal('fetch', fetchMock)

    render(
      <FrameKitLocaleProvider initialLocale="en">
        <FrameKitStudio templates={[]} user={normalUser} />
      </FrameKitLocaleProvider>
    )

    expect(screen.getByRole('heading', { name: frameKitMessages.en.settings.title })).toBeTruthy()
    expect(screen.getByRole('heading', { name: frameKitMessages.en.settings.account.title })).toBeTruthy()
    expect(screen.queryByText(frameKitMessages.en.settings.account.sessionRequired)).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('removes the users link and falls back to Account when the current administrator is demoted', async () => {
    route.pathname = '/settings/users/admin-1'
    const administrator: StudioUser = { id: 'admin-1', username: 'administrator', role: 'admin' }
    let role: StudioUser['role'] = 'admin'
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/api/framekit/users' && init?.method === 'GET') return new Response(JSON.stringify([{ ...administrator, role, active: true, createdAt: 1, updatedAt: 1 }]), { status: 200, headers: { 'content-type': 'application/json' } })
      if (url === '/api/framekit/users/admin-1' && init?.method === 'PATCH') {
        role = 'user'
        return new Response(JSON.stringify({ ...administrator, role }), { status: 200, headers: { 'content-type': 'application/json' } })
      }
      return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } })
    })
    vi.stubGlobal('fetch', fetchMock)

    render(
      <FrameKitLocaleProvider initialLocale="en">
        <FrameKitStudio templates={[]} user={administrator} />
      </FrameKitLocaleProvider>
    )

    await waitFor(() => expect(screen.getByRole('heading', { name: 'Users' })).toBeTruthy())
    expect(screen.getAllByRole('link', { name: 'Users' }).some((link) => link.getAttribute('href') === '/settings/users')).toBe(true)

    const row = screen.getByText('administrator').closest('li') as HTMLElement
    fireEvent.change(within(row).getByRole('combobox'), { target: { value: 'user' } })
    fireEvent.submit(within(row).getByRole('button', { name: 'Save changes' }).closest('form') as HTMLFormElement)

    await waitFor(() => expect(screen.getByRole('heading', { name: 'Account' })).toBeTruthy())
    expect(screen.queryByRole('link', { name: 'Users' })).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Users' })).toBeNull()
  })

  it('closes settings when the production shell collapses and expands', () => {
    render(
      <FrameKitLocaleProvider initialLocale="es">
        <FrameKitStudio templates={[]} />
      </FrameKitLocaleProvider>
    )

    fireEvent.click(screen.getByRole('button', { name: 'Opciones' }))
    expect(screen.getByRole('combobox', { name: 'Idioma de la interfaz' })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Colapsar navegación' }))
    fireEvent.click(screen.getByRole('button', { name: 'Expandir navegación' }))

    expect(screen.getByRole('button', { name: 'Opciones' }).getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByRole('combobox', { name: 'Idioma de la interfaz' })).toBeNull()
  })

  it('shows the localized loading state while the template loader is pending', () => {
    route.pathname = '/editor/social/campaign'
    route.params = { slug: ['social', 'campaign'] }
    const entry = createTemplateEntry()
    entry.load.mockReturnValue(new Promise<Awaited<ReturnType<typeof entry.load>>>(() => undefined))

    render(
      <FrameKitLocaleProvider initialLocale="en">
        <FrameKitStudio templates={[entry]} />
      </FrameKitLocaleProvider>
    )

    const loading = screen.getByLabelText('Loading...')
    expect(entry.load).toHaveBeenCalledTimes(1)
    expect(loading.getAttribute('aria-label')).toBe('Loading...')
    expect(loading.getAttribute('aria-busy')).toBe('true')
    expect(screen.queryByRole('heading', { name: 'Registry title' })).toBeNull()
  })

  it('shows the localized not-found state for an unknown template slug', async () => {
    route.pathname = '/editor/social/missing'
    route.params = { slug: ['social', 'missing'] }
    const entry = createTemplateEntry()

    render(
      <FrameKitLocaleProvider initialLocale="en">
        <FrameKitStudio templates={[entry]} />
      </FrameKitLocaleProvider>
    )

    await waitFor(() => expect(screen.getByRole('heading', { name: 'Template not found' }).textContent).toBe('Template not found'))
    expect(screen.getByText('This route does not match a template available in the catalog.').textContent).toBe('This route does not match a template available in the catalog.')
    expect(screen.getByRole('link', { name: 'Back to editor' }).getAttribute('href')).toBe('/editor')
    expect(entry.load).not.toHaveBeenCalled()
  })

  it('shows the localized brand loading state while the loader is pending', () => {
    route.pathname = '/brand/communication/hero'
    route.params = { slug: ['communication', 'hero'] }
    const { brand } = createBrandEntry()
    brand.load.mockReturnValue(new Promise<Awaited<ReturnType<typeof brand.load>>>(() => undefined))

    render(
      <FrameKitLocaleProvider initialLocale="en">
        <FrameKitStudio templates={[]} brands={[brand]} />
      </FrameKitLocaleProvider>
    )

    const loading = screen.getByLabelText('Loading component...')
    expect(brand.load).toHaveBeenCalledTimes(1)
    expect(loading.getAttribute('aria-label')).toBe('Loading component...')
    expect(loading.getAttribute('aria-busy')).toBe('true')
    expect(screen.queryByRole('heading', { name: 'Hero' })).toBeNull()
  })

  it('shows the exact not-found state for an unknown brand slug', async () => {
    route.pathname = '/brand/communication/missing'
    route.params = { slug: ['communication', 'missing'] }
    const { brand } = createBrandEntry()

    render(
      <FrameKitLocaleProvider initialLocale="en">
        <FrameKitStudio templates={[]} brands={[brand]} />
      </FrameKitLocaleProvider>
    )

    await waitFor(() => expect(screen.getByRole('heading', { name: 'Component not found' }).textContent).toBe('Component not found'))
    expect(screen.getByText('This route does not match a brand component available in the catalog.').textContent).toBe('This route does not match a brand component available in the catalog.')
    expect(screen.getByRole('link', { name: 'Back to editor' }).getAttribute('href')).toBe('/brand')
    expect(brand.load).not.toHaveBeenCalled()
  })

  it('shows loading instead of keeping the previous template ready during navigation', async () => {
    route.pathname = '/editor/social/campaign'
    route.params = { slug: ['social', 'campaign'] }
    const first = createTemplateEntry({ meta: { title: 'First template' } })
    const view = render(
      <FrameKitLocaleProvider initialLocale="en">
        <FrameKitStudio templates={[first]} />
      </FrameKitLocaleProvider>
    )

    await waitFor(() => expect(screen.getByRole('heading', { name: 'First template' }).textContent).toBe('First template'))

    const next = createTemplateEntry({ slug: 'social/launch', meta: { title: 'Next template' } })
    next.load.mockReturnValue(new Promise<Awaited<ReturnType<typeof next.load>>>(() => undefined))
    route.pathname = '/editor/social/launch'
    route.params = { slug: ['social', 'launch'] }
    view.rerender(
      <FrameKitLocaleProvider initialLocale="en">
        <FrameKitStudio templates={[first, next]} />
      </FrameKitLocaleProvider>
    )

    expect(screen.getByLabelText('Loading...').getAttribute('aria-busy')).toBe('true')
    expect(screen.queryByRole('heading', { name: 'First template' })).toBeNull()
  })

  it('ignores a template loader result that resolves after navigation', async () => {
    route.pathname = '/editor/social/campaign'
    route.params = { slug: ['social', 'campaign'] }
    const first = createTemplateEntry({ meta: { title: 'First template' } })
    const firstModule = await first.load()
    first.load.mockClear()
    const firstLoad = deferred<Awaited<ReturnType<typeof first.load>>>()
    first.load.mockReturnValue(firstLoad.promise)
    const next = createTemplateEntry({ slug: 'social/launch', meta: { title: 'Next template' } })
    const nextModule = await next.load()
    next.load.mockClear()
    const nextLoad = deferred<Awaited<ReturnType<typeof next.load>>>()
    next.load.mockReturnValue(nextLoad.promise)

    const view = render(
      <FrameKitLocaleProvider initialLocale="en">
        <FrameKitStudio templates={[first, next]} />
      </FrameKitLocaleProvider>
    )

    route.pathname = '/editor/social/launch'
    route.params = { slug: ['social', 'launch'] }
    view.rerender(
      <FrameKitLocaleProvider initialLocale="en">
        <FrameKitStudio templates={[first, next]} />
      </FrameKitLocaleProvider>
    )
    expect(screen.getByLabelText('Loading...').getAttribute('aria-busy')).toBe('true')

    nextLoad.resolve(nextModule)
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Next template' }).textContent).toBe('Next template'))

    firstLoad.resolve(firstModule)
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Next template' }).textContent).toBe('Next template')
      expect(screen.queryByRole('heading', { name: 'First template' })).toBeNull()
      expect(screen.queryByRole('alert')).toBeNull()
    })
  })

  it('ignores a template loader result after switching to the brand route', async () => {
    route.pathname = '/editor/social/campaign'
    route.params = { slug: ['social', 'campaign'] }
    const template = createTemplateEntry({ meta: { title: 'Stale template' } })
    const templateModule = await template.load()
    template.load.mockClear()
    const templateLoad = deferred<Awaited<ReturnType<typeof template.load>>>()
    template.load.mockReturnValue(templateLoad.promise)
    const { brand } = createBrandEntry({ title: 'Current component' })
    const brandModule = await brand.load()
    brand.load.mockClear()
    const brandLoad = deferred<Awaited<ReturnType<typeof brand.load>>>()
    brand.load.mockReturnValue(brandLoad.promise)

    const view = render(
      <FrameKitLocaleProvider initialLocale="en">
        <FrameKitStudio templates={[template]} brands={[brand]} />
      </FrameKitLocaleProvider>
    )

    route.pathname = '/brand/communication/hero'
    route.params = { slug: ['communication', 'hero'] }
    view.rerender(
      <FrameKitLocaleProvider initialLocale="en">
        <FrameKitStudio templates={[template]} brands={[brand]} />
      </FrameKitLocaleProvider>
    )
    expect(screen.getByLabelText('Loading component...').getAttribute('aria-busy')).toBe('true')

    brandLoad.resolve(brandModule)
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Current component' }).textContent).toBe('Current component'))

    templateLoad.resolve(templateModule)
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Current component' }).textContent).toBe('Current component')
      expect(screen.queryByRole('heading', { name: 'Stale template' })).toBeNull()
      expect(screen.queryByRole('alert')).toBeNull()
    })
  })

  it('ignores a brand loader result after switching to the template route', async () => {
    route.pathname = '/brand/communication/hero'
    route.params = { slug: ['communication', 'hero'] }
    const { brand } = createBrandEntry({ title: 'Stale component' })
    const brandModule = await brand.load()
    brand.load.mockClear()
    const brandLoad = deferred<Awaited<ReturnType<typeof brand.load>>>()
    brand.load.mockReturnValue(brandLoad.promise)
    const template = createTemplateEntry({ meta: { title: 'Current template' } })
    const templateModule = await template.load()
    template.load.mockClear()
    const templateLoad = deferred<Awaited<ReturnType<typeof template.load>>>()
    template.load.mockReturnValue(templateLoad.promise)

    const view = render(
      <FrameKitLocaleProvider initialLocale="en">
        <FrameKitStudio templates={[template]} brands={[brand]} />
      </FrameKitLocaleProvider>
    )

    route.pathname = '/editor/social/campaign'
    route.params = { slug: ['social', 'campaign'] }
    view.rerender(
      <FrameKitLocaleProvider initialLocale="en">
        <FrameKitStudio templates={[template]} brands={[brand]} />
      </FrameKitLocaleProvider>
    )
    expect(screen.getByLabelText('Loading...').getAttribute('aria-busy')).toBe('true')

    templateLoad.resolve(templateModule)
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Current template' }).textContent).toBe('Current template'))

    brandLoad.resolve(brandModule)
    await brandLoad.promise
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Current template' }).textContent).toBe('Current template')
      expect(screen.queryByRole('heading', { name: 'Stale component' })).toBeNull()
      expect(screen.queryByRole('alert')).toBeNull()
    })
  })

  it('ignores a template loader result after replacing the active manifest', async () => {
    route.pathname = '/editor/social/campaign'
    route.params = { slug: ['social', 'campaign'] }
    const previous = createTemplateEntry({ meta: { title: 'Previous template' } })
    const previousModule = await previous.load()
    previous.load.mockClear()
    const previousLoad = deferred<Awaited<ReturnType<typeof previous.load>>>()
    previous.load.mockReturnValue(previousLoad.promise)
    const current = createTemplateEntry({ meta: { title: 'Current template' } })
    const currentModule = await current.load()
    current.load.mockClear()
    const currentLoad = deferred<Awaited<ReturnType<typeof current.load>>>()
    current.load.mockReturnValue(currentLoad.promise)

    const view = render(
      <FrameKitLocaleProvider initialLocale="en">
        <FrameKitStudio templates={[previous]} />
      </FrameKitLocaleProvider>
    )

    view.rerender(
      <FrameKitLocaleProvider initialLocale="en">
        <FrameKitStudio templates={[current]} />
      </FrameKitLocaleProvider>
    )
    expect(screen.getByLabelText('Loading...').getAttribute('aria-busy')).toBe('true')

    currentLoad.resolve(currentModule)
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Current template' }).textContent).toBe('Current template'))

    previousLoad.resolve(previousModule)
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Current template' }).textContent).toBe('Current template')
      expect(screen.queryByRole('heading', { name: 'Previous template' })).toBeNull()
      expect(screen.queryByRole('alert')).toBeNull()
    })
  })

  it('passes exact resolved props to the selected template renderer', async () => {
    route.pathname = '/editor/social/campaign'
    route.params = { slug: ['social', 'campaign'] }
    const onRender = vi.fn()
    const entry = createTemplateEntry({ onRender })

    render(
      <FrameKitLocaleProvider initialLocale="es">
        <FrameKitStudio templates={[entry]} />
      </FrameKitLocaleProvider>
    )

    await waitFor(() => expect(onRender).toHaveBeenLastCalledWith({
      data: { title: 'Moon title' },
      assets: { common: {}, variants: {} },
      variant: 'moon',
      width: 100,
      height: 80
    }))

    fireEvent.change(screen.getByRole('combobox', { name: 'Variante' }), { target: { value: 'fjord' } })
    expect(onRender).toHaveBeenLastCalledWith({
      data: { title: 'Fjord title' },
      assets: { common: {}, variants: {} },
      variant: 'fjord',
      width: 100,
      height: 80
    })
  })

  it('uses registry metadata for the selected template without a slug fallback', async () => {
    route.pathname = '/editor/social/campaign'
    route.params = { slug: ['social', 'campaign'] }
    const entry = createTemplateEntry()

    render(
      <FrameKitLocaleProvider initialLocale="es">
        <FrameKitStudio templates={[entry]} />
      </FrameKitLocaleProvider>
    )

    await waitFor(() => expect(screen.getByRole('heading', { name: 'Registry title' }).textContent).toBe('Registry title'))
    expect(screen.queryByRole('heading', { name: 'Campaign' })).toBeNull()
    const metadataButton = screen.getByRole('button', { name: 'Metadata' })
    metadataButton.focus()
    fireEvent.click(metadataButton)
    const metadata = screen.getByRole('dialog', { name: 'Registry title' })
    expect(within(metadata).getByText('Descripción funcional').textContent).toBe('Descripción funcional')
    expect(within(metadata).getByText('Objetivo de marketing').textContent).toBe('Objetivo de marketing')
    expect(within(metadata).getByText('social').textContent).toBe('social')
    expect(within(metadata).getByText('launch').textContent).toBe('launch')
    expect(screen.getByText('100 × 80').textContent).toBe('100 × 80')

    fireEvent.click(within(metadata).getByRole('button', { name: 'Cerrar' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(metadataButton)
  })

  it('rejects a registry definition with different dimensions', async () => {
    route.pathname = '/editor/social/campaign'
    route.params = { slug: ['social', 'campaign'] }

    render(
      <FrameKitLocaleProvider initialLocale="es">
        <FrameKitStudio templates={[createTemplateEntry({ width: 200 })]} />
      </FrameKitLocaleProvider>
    )

    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('La plantilla no es válida'))
  })

  it('rejects a registry definition with a different height', async () => {
    route.pathname = '/editor/social/campaign'
    route.params = { slug: ['social', 'campaign'] }

    render(
      <FrameKitLocaleProvider initialLocale="es">
        <FrameKitStudio templates={[createTemplateEntry({ height: 90 })]} />
      </FrameKitLocaleProvider>
    )

    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('La plantilla no es válida'))
  })

  it('rejects a loaded definition that fails validation', async () => {
    route.pathname = '/editor/social/campaign'
    route.params = { slug: ['social', 'campaign'] }
    const entry = createTemplateEntry()
    entry.load.mockResolvedValue({ default: {} as never })

    render(
      <FrameKitLocaleProvider initialLocale="es">
        <FrameKitStudio templates={[entry]} />
      </FrameKitLocaleProvider>
    )

    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('La plantilla no es válida'))
  })

  it('keeps the selected variant independent from the Studio interface locale', async () => {
    route.pathname = '/editor/social/campaign'
    route.params = { slug: ['social', 'campaign'] }
    const entry = createTemplateEntry()

    render(
      <FrameKitLocaleProvider initialLocale="es">
        <FrameKitStudio templates={[entry]} />
      </FrameKitLocaleProvider>
    )

    const variant = await waitFor(() => screen.getByRole('combobox', { name: 'Variante' }))
    fireEvent.change(variant, { target: { value: 'fjord' } })
    fireEvent.click(screen.getByRole('button', { name: 'Opciones' }))
    fireEvent.change(screen.getByRole('combobox', { name: 'Idioma de la interfaz' }), { target: { value: 'en' } })

    expect((screen.getByRole('combobox', { name: 'Variant' }) as HTMLSelectElement).value).toBe('fjord')
    expect(document.documentElement.lang).toBe('en')
    expect(document.cookie).toBe('locale=en')
    expect(screen.getByRole('heading', { name: 'Registry title' }).textContent).toBe('Registry title')
  })

  it('uses a localized load error instead of exposing the loader error', async () => {
    route.pathname = '/editor/social/campaign'
    route.params = { slug: ['social', 'campaign'] }
    const entry = createTemplateEntry()
    entry.load.mockRejectedValue(new Error('private loader failure'))

    render(
      <FrameKitLocaleProvider initialLocale="en">
        <FrameKitStudio templates={[entry]} />
      </FrameKitLocaleProvider>
    )

    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Error loading template'))
    expect(screen.queryByText('private loader failure')).toBeNull()
  })

  it('loads and renders a brand preview without a user', async () => {
    route.pathname = '/brand/communication/hero'
    route.params = { slug: ['communication', 'hero'] }
    const { brand } = createBrandEntry()

    render(
      <FrameKitLocaleProvider initialLocale="en">
        <FrameKitStudio templates={[]} brands={[brand]} />
      </FrameKitLocaleProvider>
    )

    await waitFor(() => expect(screen.getByRole('heading', { name: 'Hero' }).textContent).toBe('Hero'))
    expect(brand.load).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('region', { name: 'Component preview' }).getAttribute('aria-label')).toBe('Component preview')
    expect(screen.getByText('Brand preview').textContent).toBe('Brand preview')
    expect(screen.getByText('A hero component.').textContent).toBe('A hero component.')
    expect(screen.getByText('Edit the implementation in code and use this preview to verify the result.').textContent).toBe('Edit the implementation in code and use this preview to verify the result.')
  })

  it('uses the localized brand load error instead of exposing the loader error', async () => {
    route.pathname = '/brand/communication/hero'
    route.params = { slug: ['communication', 'hero'] }
    const { brand } = createBrandEntry()
    brand.load.mockRejectedValue(new Error('private brand loader failure'))

    render(
      <FrameKitLocaleProvider initialLocale="en">
        <FrameKitStudio templates={[]} brands={[brand]} />
      </FrameKitLocaleProvider>
    )

    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('The component could not be loaded'))
    expect(screen.queryByText('private brand loader failure')).toBeNull()
  })
})
