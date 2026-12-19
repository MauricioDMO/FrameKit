// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { FrameKitNavigation, FrameKitNavigationTree } from '@/editor/navigation/framekit-navigation'
import type { TemplateNavigationNode } from '@/editor/navigation/navigation'

vi.mock('next/link', () => ({
  default: ({ children, href, ...props }: React.PropsWithChildren<{ href: string }>) => <a href={href} {...props}>{children}</a>
}))

const navigation = {
  type: 'folder' as const,
  id: 'catalog',
  slug: 'catalog',
  title: 'Catalog',
  children: [{
    type: 'folder' as const,
    id: 'catalog/category',
    slug: 'catalog/category',
    title: 'Category',
    children: [{ type: 'template' as const, id: 'catalog/category/first', slug: 'catalog/category/first', title: 'First', href: '/editor/catalog/category/first' }]
  }]
}

const unselectedNavigation = {
  ...navigation,
  children: [{
    ...navigation.children[0],
    children: [{ type: 'template' as const, id: 'catalog/category/other', slug: 'catalog/category/other', title: 'Other', href: '/editor/catalog/category/other' }]
  }]
}

const siblingNavigation: TemplateNavigationNode[] = [
  {
    type: 'folder' as const,
    id: 'catalog/category',
    slug: 'catalog/category',
    title: 'Category',
    children: [{ type: 'template' as const, id: 'catalog/category/other', slug: 'catalog/category/other', title: 'Other', href: '/editor/catalog/category/other' }]
  },
  {
    type: 'folder' as const,
    id: 'catalog/seasonal',
    slug: 'catalog/seasonal',
    title: 'Seasonal',
    children: [{ type: 'template' as const, id: 'catalog/seasonal/poster', slug: 'catalog/seasonal/poster', title: 'Poster', href: '/editor/catalog/seasonal/poster' }]
  }
]

beforeEach(() => localStorage.clear())
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  localStorage.clear()
})

describe('FrameKitNavigation', () => {
  it('keeps nested folder indicators independent', () => {
    localStorage.setItem('framekit:navigation:v1', JSON.stringify({ catalog: true, 'catalog/category': false }))

    render(<FrameKitNavigationTree nodes={[unselectedNavigation]} />)

    expect(screen.getByRole('button', { name: 'Catalog' }).getAttribute('aria-expanded')).toBe('true')
    const categoryButton = screen.getByRole('button', { name: 'Category' })
    expect(categoryButton.getAttribute('aria-expanded')).toBe('false')
    expect(categoryButton.querySelector('svg')?.classList.contains('rotate-90')).toBe(false)
    expect(screen.queryByRole('link', { name: 'Other' })).toBeNull()
  })

  it('applies the persisted closed state before the initial assertion', () => {
    localStorage.setItem('framekit:navigation:v1', JSON.stringify({ catalog: false }))

    render(<FrameKitNavigation node={unselectedNavigation} />)

    expect(screen.getByRole('button', { name: 'Catalog' }).getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByRole('link', { name: 'Other' })).toBeNull()
  })

  it('restores a folder state from localStorage', () => {
    render(<FrameKitNavigation node={unselectedNavigation} />)

    fireEvent.click(screen.getByRole('button', { name: 'Catalog' }))
    expect(screen.queryByRole('link', { name: 'Other' })).toBeNull()

    cleanup()
    render(<FrameKitNavigation node={unselectedNavigation} />)

    expect(screen.getByRole('button', { name: 'Catalog' }).getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByRole('link', { name: 'Other' })).toBeNull()
  })

  it('ignores malformed persisted state', () => {
    localStorage.setItem('framekit:navigation:v1', '{invalid')

    render(<FrameKitNavigation node={navigation} />)

    expect(screen.getByRole('button', { name: 'Catalog' }).getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByRole('link', { name: 'First' })).toBeTruthy()
  })

  it('ignores persisted folder values with the wrong type', () => {
    localStorage.setItem('framekit:navigation:v1', JSON.stringify({ catalog: 'false', 'catalog/category': 0 }))

    render(<FrameKitNavigation node={unselectedNavigation} />)

    expect(screen.getByRole('button', { name: 'Catalog' }).getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByRole('button', { name: 'Category' }).getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByRole('link', { name: 'Other' })).toBeTruthy()
  })

  it('uses open defaults when localStorage reads fail', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('storage unavailable')
    })

    render(<FrameKitNavigation node={unselectedNavigation} />)

    expect(screen.getByRole('button', { name: 'Catalog' }).getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByRole('link', { name: 'Other' })).toBeTruthy()
  })

  it('keeps toggles working when localStorage writes fail', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('storage unavailable')
    })

    render(<FrameKitNavigation node={unselectedNavigation} />)

    const catalog = screen.getByRole('button', { name: 'Catalog' })
    expect(() => fireEvent.click(catalog)).not.toThrow()
    expect(catalog.getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByRole('link', { name: 'Other' })).toBeNull()
  })

  it('renders the template href without marking an unselected pathname', () => {
    render(<FrameKitNavigationTree nodes={[unselectedNavigation]} pathname="/editor/catalog/category/missing" />)

    const link = screen.getByRole('link', { name: 'Other' })
    expect(link.getAttribute('href')).toBe('/editor/catalog/category/other')
    expect(link.getAttribute('aria-current')).toBeNull()
    expect(link.className).not.toContain('font-bold')
  })

  it('supports omitting pathname without marking a template selected', () => {
    render(<FrameKitNavigation node={navigation} />)

    const link = screen.getByRole('link', { name: 'First' })
    expect(link.getAttribute('aria-current')).toBeNull()
    expect(link.className).not.toContain('font-bold')
  })

  it('keeps selected templates subdued and draws scope lines only for folders', () => {
    render(<FrameKitNavigationTree nodes={[navigation]} pathname="/editor/catalog/category/first" />)

    const link = screen.getByRole('link', { name: 'First' })
    expect(link.getAttribute('href')).toBe('/editor/catalog/category/first')
    expect(link.getAttribute('aria-current')).toBe('page')
    expect(link.className).toContain('bg-white/10')
    expect(link.className.split(' ')).not.toContain('bg-fk-mint-200')
    expect(link.querySelector('span[aria-hidden="true"]')).toBeNull()
    expect(link.style.paddingLeft).toBe('41px')
    const scopeLine = document.querySelector('div.relative > span[aria-hidden="true"]')
    expect(scopeLine).toBeTruthy()
    expect((scopeLine as HTMLElement).style.left).toBe('17px')
    expect(screen.getByRole('button', { name: 'Catalog' }).className).toContain('focus-visible:')
  })

  it('keeps folders and template links keyboard-focusable with visible focus styles', () => {
    render(<FrameKitNavigationTree nodes={[navigation]} pathname="/editor/catalog/category/first" />)

    const folder = screen.getByRole('button', { name: 'Catalog' })
    const link = screen.getByRole('link', { name: 'First' })

    expect(folder.tagName).toBe('BUTTON')
    expect(folder.getAttribute('type')).toBe('button')
    expect(link.tagName).toBe('A')

    folder.focus()
    expect(document.activeElement).toBe(folder)
    expect(folder.className).toContain('focus-visible:')

    link.focus()
    expect(document.activeElement).toBe(link)
    expect(link.className).toContain('focus-visible:')
  })

  it('keeps the selected template visible when its folders are collapsed', () => {
    localStorage.setItem('framekit:navigation:v1', JSON.stringify({ catalog: false, 'catalog/category': false }))

    render(<FrameKitNavigationTree nodes={[navigation]} pathname="/editor/catalog/category/first" />)

    expect(screen.getByRole('button', { name: 'Catalog' }).getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByRole('button', { name: 'Category' }).getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByRole('link', { name: 'First' }).getAttribute('aria-current')).toBe('page')
  })

  it('moves focus through visible items and opens, enters, and closes folders with arrow keys', () => {
    localStorage.setItem('framekit:navigation:v1', JSON.stringify({ 'catalog/category': false }))
    render(<FrameKitNavigationTree nodes={[unselectedNavigation]} />)

    const catalog = screen.getByRole('button', { name: 'Catalog' })
    const category = screen.getByRole('button', { name: 'Category' })
    const press = (key: string) => fireEvent.keyDown(document.activeElement as HTMLElement, { key })

    catalog.focus()
    press('ArrowDown')
    expect(document.activeElement).toBe(category)

    press('ArrowRight')
    expect(category.getAttribute('aria-expanded')).toBe('true')
    expect(document.activeElement).toBe(category)

    press('ArrowRight')
    const other = screen.getByRole('link', { name: 'Other' })
    expect(document.activeElement).toBe(other)

    press('ArrowLeft')
    expect(document.activeElement).toBe(category)

    press('ArrowLeft')
    expect(category.getAttribute('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(category)

    press('ArrowLeft')
    expect(document.activeElement).toBe(catalog)

    press('End')
    expect(document.activeElement).toBe(category)
    press('ArrowUp')
    expect(document.activeElement).toBe(catalog)
  })

  it('moves to the parent instead of closing a folder that holds the selected template', () => {
    render(<FrameKitNavigationTree nodes={[navigation]} pathname="/editor/catalog/category/first" />)

    const category = screen.getByRole('button', { name: 'Category' })
    category.focus()
    fireEvent.keyDown(category, { key: 'ArrowLeft' })

    expect(category.getAttribute('aria-expanded')).toBe('true')
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Catalog' }))
  })

  it('toggles sibling folders independently and persists both states', () => {
    render(<FrameKitNavigationTree nodes={siblingNavigation} />)

    const category = screen.getByRole('button', { name: 'Category' })
    const seasonal = screen.getByRole('button', { name: 'Seasonal' })
    fireEvent.click(category)

    expect(category.getAttribute('aria-expanded')).toBe('false')
    expect(seasonal.getAttribute('aria-expanded')).toBe('true')
    expect(screen.queryByRole('link', { name: 'Other' })).toBeNull()
    expect(screen.getByRole('link', { name: 'Poster' })).toBeTruthy()

    fireEvent.click(seasonal)
    expect(seasonal.getAttribute('aria-expanded')).toBe('false')
    expect(JSON.parse(localStorage.getItem('framekit:navigation:v1') as string)).toEqual({
      'catalog/category': false,
      'catalog/seasonal': false
    })

    fireEvent.click(category)
    expect(category.getAttribute('aria-expanded')).toBe('true')
    expect(seasonal.getAttribute('aria-expanded')).toBe('false')
    expect(screen.getByRole('link', { name: 'Other' })).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Poster' })).toBeNull()
  })
})
