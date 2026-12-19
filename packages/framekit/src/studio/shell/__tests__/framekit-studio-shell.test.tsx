// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { TemplateNavigationNode } from '@/editor/navigation/navigation'
import { frameKitMessages } from '@/studio/i18n/messages'
import { FrameKitStudioShell } from '@/studio/shell/framekit-studio-shell'

vi.mock('next/link', () => ({
  default: ({ children, href, ...props }: React.PropsWithChildren<{ href: string }>) => <a href={href} {...props}>{children}</a>
}))

const route = vi.hoisted(() => ({ pathname: '/editor/catalog/second' }))

vi.mock('next/navigation', () => ({
  usePathname: () => route.pathname
}))

beforeEach(() => {
  vi.spyOn(window.history, 'pushState').mockImplementation(() => {})
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  localStorage.clear()
  route.pathname = '/editor/catalog/second'
})

const navigation: TemplateNavigationNode[] = [{
  type: 'folder',
  id: 'catalog',
  slug: 'catalog',
  title: 'Catalog',
  children: [
    { type: 'template', id: 'catalog/first', slug: 'catalog/first', title: 'First', href: '/editor/catalog/first' },
    { type: 'template', id: 'catalog/second', slug: 'catalog/second', title: 'Second', href: '/editor/catalog/second' }
  ]
}]

function StatefulShell ({ initiallyCollapsed = true }: { initiallyCollapsed?: boolean }) {
  const [collapsed, setCollapsed] = useState(initiallyCollapsed)

  return (
    <FrameKitStudioShell
      section="editor"
      navigation={navigation}
      messages={frameKitMessages.en}
      locale="en"
      onLocaleChange={vi.fn()}
      sidebarCollapsed={collapsed}
      onToggleSidebar={() => setCollapsed((current) => !current)}
    >
      <button type="button">Toolbar action</button>
      <div data-fk-editor-content="">
        <input aria-label="Headline" />
      </div>
    </FrameKitStudioShell>
  )
}

describe('FrameKitStudioShell', () => {
  it('toggles the sidebar with Ctrl+B and moves focus to the current template or the editor fields', async () => {
    render(<StatefulShell />)
    expect(screen.queryByRole('navigation')).toBeNull()

    fireEvent.keyDown(document, { key: 'b', ctrlKey: true })

    expect(screen.getByRole('navigation')).toBeTruthy()
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('link', { name: 'Second' })))

    fireEvent.keyDown(document, { key: 'b', ctrlKey: true })

    expect(screen.queryByRole('navigation')).toBeNull()
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Headline' })))
  })

  it('opens a template with Space or a plain click through history without leaving the tree', () => {
    render(<StatefulShell initiallyCollapsed={false} />)
    const first = screen.getByRole('link', { name: 'First' })
    first.focus()

    fireEvent.keyDown(first, { key: ' ' })

    expect(window.history.pushState).toHaveBeenCalledWith(null, '', '/editor/catalog/first')
    expect(document.activeElement).toBe(first)

    const clickNotPrevented = fireEvent.click(first)

    expect(clickNotPrevented).toBe(false)
    expect(window.history.pushState).toHaveBeenCalledTimes(2)
  })

  it('moves focus to the editor fields with Enter on the current template', () => {
    render(<StatefulShell initiallyCollapsed={false} />)
    const second = screen.getByRole('link', { name: 'Second' })
    second.focus()

    fireEvent.keyDown(second, { key: 'Enter' })

    expect(window.history.pushState).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Headline' }))
  })

  it('waits for the opened route before moving focus to the editor fields with Enter', () => {
    const { rerender } = render(<StatefulShell initiallyCollapsed={false} />)
    const first = screen.getByRole('link', { name: 'First' })
    first.focus()

    fireEvent.keyDown(first, { key: 'Enter' })

    expect(window.history.pushState).toHaveBeenCalledWith(null, '', '/editor/catalog/first')
    expect(document.activeElement).toBe(first)

    route.pathname = '/editor/catalog/first'
    rerender(<StatefulShell initiallyCollapsed={false} />)

    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Headline' }))
  })

  it('focuses the current template with Ctrl+Shift+E, expanding a collapsed sidebar first', async () => {
    render(<StatefulShell />)

    fireEvent.keyDown(document, { key: 'E', ctrlKey: true, shiftKey: true })

    const second = await screen.findByRole('link', { name: 'Second' })
    await waitFor(() => expect(document.activeElement).toBe(second))

    screen.getByRole('textbox', { name: 'Headline' }).focus()
    fireEvent.keyDown(document, { key: 'E', ctrlKey: true, shiftKey: true })

    expect(document.activeElement).toBe(second)
  })
})
