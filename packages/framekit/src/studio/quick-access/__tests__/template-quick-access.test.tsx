// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { defineTemplate, field } from '@/index'
import type { TemplateRegistryEntry } from '@/types'

import { FrameKitStudio } from '@/studio/framekit-studio'
import { FrameKitLocaleProvider } from '@/studio/i18n/locale-provider'
import type { FrameKitLocale } from '@/studio/i18n/messages'

vi.mock('next/link', () => ({
  default: ({ children, href, ...props }: React.PropsWithChildren<{ href: string }>) => <a href={href} {...props}>{children}</a>
}))

const route = vi.hoisted(() => ({ pathname: '/editor' }))

vi.mock('next/navigation', () => ({
  useParams: () => ({}),
  usePathname: () => route.pathname,
  useRouter: () => ({ replace: vi.fn() })
}))

const recentKey = 'framekit:recent-templates:v1'
const pinnedKey = 'framekit:pinned-templates:v1'

beforeEach(() => {
  localStorage.clear()
  vi.spyOn(window.history, 'pushState').mockImplementation(() => {})
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  localStorage.clear()
  route.pathname = '/editor'
})

function createTemplateEntry (slug: string, title: string) {
  const definition = defineTemplate({
    meta: { title },
    width: 100,
    height: 80,
    fields: { title: field.text({ label: 'Title' }) },
    content: { main: { title } },
    variants: { default: 'main', labels: { main: 'Main' } },
    render: (props) => <span>{props.data.title}</span>
  })

  return {
    slug,
    segments: slug.split('/'),
    meta: { title },
    width: 100,
    height: 80,
    variants: definition.variants,
    variantKeys: Object.keys(definition.content),
    assets: { common: {}, variants: {} },
    load: vi.fn(async () => ({ default: definition }))
  } satisfies TemplateRegistryEntry
}

const alpha = createTemplateEntry('alpha', 'Alpha')
const bravo = createTemplateEntry('bravo', 'Bravo')
const charlie = createTemplateEntry('charlie', 'Charlie')
const delta = createTemplateEntry('delta', 'Delta')
const echo = createTemplateEntry('echo', 'Echo')

function renderStudio (templates: readonly TemplateRegistryEntry[], locale: FrameKitLocale = 'en') {
  // A fresh element on each render: React skips re-rendering an identical element after the mocked route changes.
  const ui = () => (
    <FrameKitLocaleProvider initialLocale={locale}>
      <FrameKitStudio templates={templates} />
    </FrameKitLocaleProvider>
  )
  const view = render(ui())
  return { ...view, rerender: () => view.rerender(ui()) }
}

async function visit (view: { rerender: () => void }, template: { slug: string, meta: { title: string } }) {
  route.pathname = `/editor/${template.slug}`
  view.rerender()
  await waitFor(() => expect(screen.getByRole('heading', { name: template.meta.title })).toBeTruthy())
}

function sectionTitles (name: string): string[] | null {
  const section = screen.queryByRole('region', { name })
  return section ? within(section).getAllByRole('link').map((link) => link.textContent ?? '') : null
}

function optionTitles (): string[] {
  return screen.queryAllByRole('option').map((option) => option.querySelector('span span')?.textContent ?? '')
}

describe('template switcher', () => {
  it('filters by title and folder path without loading templates and opens the keyboard selection', () => {
    const templates = [
      createTemplateEntry('social/instagram/story', 'Launch story'),
      createTemplateEntry('social/instagram/post', 'Square post'),
      createTemplateEntry('print/flyer', 'Flyer')
    ]
    renderStudio(templates)

    fireEvent.click(screen.getByRole('button', { name: 'Search templates' }))
    const input = screen.getByRole('combobox', { name: 'Search templates' })
    expect(document.activeElement).toBe(input)

    fireEvent.change(input, { target: { value: 'FLYER' } })
    expect(optionTitles()).toEqual(['Flyer'])

    fireEvent.change(input, { target: { value: 'social / instagram' } })
    expect(optionTitles()).toEqual(['Launch story', 'Square post'])

    fireEvent.keyDown(input, { key: 'ArrowDown' })
    fireEvent.keyDown(input, { key: 'Enter' })

    expect(window.history.pushState).toHaveBeenCalledWith(null, '', '/editor/social/instagram/post')
    expect(screen.queryByRole('dialog')).toBeNull()
    for (const template of templates) expect(template.load).not.toHaveBeenCalled()
  })

  it('opens with Ctrl+K, closes with Escape restoring focus, and reopens with an empty query', () => {
    renderStudio([alpha, bravo])
    const trigger = screen.getByRole('button', { name: 'Search templates' })
    trigger.focus()

    fireEvent.keyDown(document, { key: 'k', ctrlKey: true })
    const input = screen.getByRole('combobox', { name: 'Search templates' })
    fireEvent.change(input, { target: { value: 'bra' } })
    fireEvent.keyDown(input, { key: 'Escape' })

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(trigger)

    fireEvent.keyDown(document, { key: 'k', ctrlKey: true })
    expect((screen.getByRole('combobox', { name: 'Search templates' }) as HTMLInputElement).value).toBe('')
    expect(optionTitles()).toEqual(['Alpha', 'Bravo'])
  })

  it('shows a localized message when nothing matches', () => {
    renderStudio([alpha], 'es')

    fireEvent.click(screen.getByRole('button', { name: 'Buscar plantillas' }))
    fireEvent.change(screen.getByRole('combobox', { name: 'Buscar plantillas' }), { target: { value: 'zzz' } })

    expect(screen.getByRole('status').textContent).toBe('Ninguna plantilla coincide con "zzz".')
  })

  it('offers no switcher when there are no templates', () => {
    renderStudio([])

    fireEvent.keyDown(document, { key: 'k', ctrlKey: true })

    expect(screen.queryByRole('button', { name: 'Search templates' })).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('recent templates', () => {
  it('lists the last three other templates, most recent first, and keeps them after a remount', async () => {
    const templates = [alpha, bravo, charlie, delta, echo]
    const view = renderStudio(templates)

    for (const template of [alpha, bravo, charlie, delta, alpha, echo]) await visit(view, template)

    expect(sectionTitles('Recent')).toEqual(['Alpha', 'Delta', 'Charlie'])

    view.unmount()
    route.pathname = '/editor'
    renderStudio(templates)

    await waitFor(() => expect(sectionTitles('Recent')).toEqual(['Echo', 'Alpha', 'Delta']))
  })

  it('ignores stale and invalid stored entries', async () => {
    localStorage.setItem(recentKey, JSON.stringify(['removed', 42, '', 'bravo', 'alpha', 'bravo']))
    renderStudio([alpha, bravo])

    await waitFor(() => expect(sectionTitles('Recent')).toEqual(['Bravo', 'Alpha']))
  })

  it('hides the section when stored history is malformed', async () => {
    localStorage.setItem(recentKey, '{not json')
    localStorage.setItem(pinnedKey, '"alpha"')
    renderStudio([alpha])

    await waitFor(() => expect(screen.getByRole('button', { name: 'Search templates' })).toBeTruthy())
    expect(sectionTitles('Recent')).toBeNull()
    expect(sectionTitles('Pinned')).toBeNull()
  })

  it('does not record a template whose load fails', async () => {
    const broken = createTemplateEntry('broken', 'Broken')
    broken.load.mockRejectedValue(new Error('load failed'))
    const view = renderStudio([alpha, broken])

    await visit(view, alpha)
    route.pathname = '/editor/broken'
    view.rerender()
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Error loading template'))
    route.pathname = '/editor'
    view.rerender()

    await waitFor(() => expect(sectionTitles('Recent')).toEqual(['Alpha']))
    expect(JSON.parse(localStorage.getItem(recentKey) ?? '[]')).toEqual(['alpha'])
  })
})

describe('pinned templates', () => {
  it('pins with the shortcut and buttons, removes pins from Recent, and persists across remounts', async () => {
    localStorage.setItem(recentKey, JSON.stringify(['alpha', 'bravo']))
    route.pathname = '/editor/charlie'
    const templates = [alpha, bravo, charlie]
    const view = renderStudio(templates)
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Charlie' })).toBeTruthy())
    expect(sectionTitles('Recent')).toEqual(['Alpha', 'Bravo'])

    fireEvent.keyDown(document, { key: 'p', ctrlKey: true, altKey: true })
    expect(sectionTitles('Pinned')).toEqual(['Charlie'])
    const tree = screen.getByRole('navigation', { name: 'Templates' })
    expect(within(tree).getByRole('button', { name: 'Unpin Charlie' }).getAttribute('aria-pressed')).toBe('true')

    fireEvent.click(within(tree).getByRole('button', { name: 'Unpin Charlie' }))
    expect(sectionTitles('Pinned')).toBeNull()
    fireEvent.click(within(tree).getByRole('button', { name: 'Pin Charlie' }))
    expect(sectionTitles('Pinned')).toEqual(['Charlie'])

    fireEvent.click(within(screen.getByRole('region', { name: 'Recent' })).getByRole('button', { name: 'Pin Alpha' }))
    expect(sectionTitles('Pinned')).toEqual(['Charlie', 'Alpha'])
    expect(sectionTitles('Recent')).toEqual(['Bravo'])

    view.unmount()
    renderStudio(templates)
    await waitFor(() => expect(sectionTitles('Pinned')).toEqual(['Charlie', 'Alpha']))

    fireEvent.click(within(screen.getByRole('region', { name: 'Pinned' })).getByRole('button', { name: 'Unpin Alpha' }))
    expect(sectionTitles('Pinned')).toEqual(['Charlie'])
    expect(sectionTitles('Recent')).toEqual(['Alpha', 'Bravo'])
  })

  it('moves with the arrow keys between pinned, recent, and the template tree', async () => {
    localStorage.setItem(recentKey, JSON.stringify(['bravo']))
    localStorage.setItem(pinnedKey, JSON.stringify(['alpha']))
    renderStudio([alpha, bravo])
    await waitFor(() => expect(sectionTitles('Recent')).toEqual(['Bravo']))

    const pinned = within(screen.getByRole('region', { name: 'Pinned' })).getByRole('link', { name: 'Alpha' })
    const recent = within(screen.getByRole('region', { name: 'Recent' })).getByRole('link', { name: 'Bravo' })
    const treeFirst = within(screen.getByRole('navigation', { name: 'Templates' })).getByRole('link', { name: 'Alpha' })

    pinned.focus()
    fireEvent.keyDown(pinned, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(recent)
    fireEvent.keyDown(recent, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(treeFirst)
    fireEvent.keyDown(treeFirst, { key: 'ArrowUp' })
    expect(document.activeElement).toBe(recent)
    fireEvent.keyDown(recent, { key: 'Home' })
    expect(document.activeElement).toBe(pinned)
  })

  it('moves between a template and its pin button with Left/Right, and between pin buttons with Up/Down', async () => {
    renderStudio([alpha, bravo])
    const tree = await screen.findByRole('navigation', { name: 'Templates' })
    const alphaLink = within(tree).getByRole('link', { name: 'Alpha' })
    const alphaPin = within(tree).getByRole('button', { name: 'Pin Alpha' })
    const bravoPin = within(tree).getByRole('button', { name: 'Pin Bravo' })

    alphaLink.focus()
    fireEvent.keyDown(alphaLink, { key: 'ArrowRight' })
    expect(document.activeElement).toBe(alphaPin)
    fireEvent.keyDown(alphaPin, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(bravoPin)
    fireEvent.keyDown(bravoPin, { key: 'ArrowUp' })
    expect(document.activeElement).toBe(alphaPin)
    fireEvent.keyDown(alphaPin, { key: 'ArrowLeft' })
    expect(document.activeElement).toBe(alphaLink)
  })
})
