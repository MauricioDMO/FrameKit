'use client'

import { usePathname } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent, ReactNode } from 'react'

import type { TemplateNavigationNode } from '@/editor/navigation/navigation'
import type { FrameKitLocale, FrameKitStudioMessages } from '@/studio/i18n/messages'
import { isPinShortcut, isSwitcherShortcut } from '@/studio/quick-access/shortcuts'
import { TemplateSwitcher } from '@/studio/quick-access/template-switcher'
import type { StudioQuickAccess, StudioTemplateLink } from '@/studio/quick-access/use-template-quick-access'
import type { FrameKitStudioSection, StudioUser } from '@/studio/types'
import { StudioSidebar } from './studio-sidebar'

type FrameKitStudioShellProps = {
  user?: StudioUser
  section: FrameKitStudioSection
  navigation: readonly TemplateNavigationNode[]
  messages: FrameKitStudioMessages
  locale: FrameKitLocale
  onLocaleChange: (locale: FrameKitLocale) => void
  sidebarCollapsed: boolean
  onToggleSidebar: () => void
  /** Pinned/recent templates and the template switcher; omitted, neither is shown. */
  quickAccess?: StudioQuickAccess
  children: ReactNode
}

export function FrameKitStudioShell ({
  user,
  section,
  navigation,
  messages,
  locale,
  onLocaleChange,
  sidebarCollapsed,
  onToggleSidebar,
  quickAccess,
  children
}: FrameKitStudioShellProps) {
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [switcherOpen, setSwitcherOpen] = useState(false)
  const [contentFocusHref, setContentFocusHref] = useState<string | null>(null)
  const pathname = usePathname()
  const sidebarRef = useRef<HTMLElement>(null)
  const mainRef = useRef<HTMLElement>(null)
  const pendingFocus = useRef<'navigation' | 'content' | null>(null)
  const toggleRef = useRef(handleToggleSidebar)
  toggleRef.current = handleToggleSidebar
  const sidebarCollapsedRef = useRef(sidebarCollapsed)
  sidebarCollapsedRef.current = sidebarCollapsed
  const canSwitch = (quickAccess?.templates.length ?? 0) > 0
  const shortcutStateRef = useRef({ canSwitch, switcherOpen, quickAccess })
  shortcutStateRef.current = { canSwitch, switcherOpen, quickAccess }

  function handleToggleSidebar () {
    onToggleSidebar()
    setSettingsOpen(false)
  }

  useEffect(() => {
    function handleShortcut (event: KeyboardEvent) {
      const { canSwitch, switcherOpen, quickAccess } = shortcutStateRef.current
      // The open switcher owns the keyboard; its own handlers run first and prevent default.
      if (switcherOpen || event.defaultPrevented) return

      if (isSwitcherShortcut(event)) {
        if (!canSwitch) return
        event.preventDefault()
        setSwitcherOpen(true)
        return
      }

      if (isPinShortcut(event)) {
        if (!quickAccess?.current) return
        event.preventDefault()
        quickAccess.togglePin(quickAccess.current.slug)
        return
      }

      if (!(event.ctrlKey || event.metaKey) || event.altKey) return
      const key = event.key.toLowerCase()

      if (event.shiftKey && key === 'e') {
        event.preventDefault()
        if (!sidebarCollapsedRef.current) return focusNavigation(sidebarRef.current)
        pendingFocus.current = 'navigation'
        toggleRef.current()
        return
      }

      if (event.shiftKey || key !== 'b') return
      event.preventDefault()
      pendingFocus.current = sidebarCollapsedRef.current ? 'navigation' : 'content'
      toggleRef.current()
    }

    document.addEventListener('keydown', handleShortcut)
    return () => document.removeEventListener('keydown', handleShortcut)
  }, [])

  useEffect(() => {
    const target = pendingFocus.current
    if (!target) return
    pendingFocus.current = null
    // The navigation tree restores persisted folder state in a layout effect, so wait one frame for its items.
    const frame = requestAnimationFrame(() => {
      if (target === 'navigation') focusNavigation(sidebarRef.current)
      else focusContent(mainRef.current)
    })
    return () => cancelAnimationFrame(frame)
  }, [sidebarCollapsed])

  /**
   * Opens a tree template without a server navigation. A router navigation re-renders the Studio page,
   * which remounts the sidebar and drops keyboard focus from the tree.
   */
  function openTemplate (href: string) {
    if (href !== pathname) window.history.pushState(null, '', href)
  }

  /** Space opens a template while the tree keeps focus; Enter opens it and moves focus to the content editor. */
  function handleSidebarKeyDown (event: ReactKeyboardEvent<HTMLElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    if (event.key !== ' ' && event.key !== 'Enter') return
    const href = templateHref(event.target)
    if (!href) return

    event.preventDefault()
    openTemplate(href)
    if (event.key === 'Enter') setContentFocusHref(href)
  }

  function handleSidebarClick (event: ReactMouseEvent<HTMLElement>) {
    if (event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    const href = templateHref(event.target)
    if (!href) return

    event.preventDefault()
    openTemplate(href)
  }

  useEffect(() => {
    const main = mainRef.current
    if (!contentFocusHref || contentFocusHref !== pathname || !main) return

    // Wait until the new route's content has finished loading before moving focus into it.
    function focusWhenReady () {
      if (!main || main.querySelector('[aria-busy="true"]')) return false
      focusContent(main)
      setContentFocusHref(null)
      return true
    }

    if (focusWhenReady()) return
    const observer = new MutationObserver(() => {
      if (focusWhenReady()) observer.disconnect()
    })
    observer.observe(main, { childList: true, subtree: true })
    return () => observer.disconnect()
  }, [contentFocusHref, pathname])

  function selectTemplate (template: StudioTemplateLink) {
    setSwitcherOpen(false)
    openTemplate(template.href)
    setContentFocusHref(template.href)
  }

  function handleToggleSettings () {
    setSettingsOpen((open) => !open)
  }

  const sidebarCollapseClass = sidebarCollapsed ? 'lg:grid-cols-[56px_1fr]' : 'lg:grid-cols-[296px_1fr]'
  const sidebarHeightClass = sidebarCollapsed ? 'h-20.5 lg:h-screen' : ''

  return (
    <div className={`min-h-screen bg-fk-ivory-200 lg:grid dark:bg-fk-forest-400 ${sidebarCollapseClass} xl:h-dvh xl:min-h-0 xl:overflow-hidden`}>
      <aside ref={sidebarRef} onKeyDown={handleSidebarKeyDown} onClickCapture={handleSidebarClick} className={`flex flex-col border-b border-white/10 bg-fk-forest-400 text-white lg:sticky lg:top-0 lg:h-screen lg:border-r lg:border-b-0 ${sidebarHeightClass}`}>
        <StudioSidebar
          user={user}
          section={section}
          navigation={navigation}
          messages={messages}
          locale={locale}
          onLocaleChange={onLocaleChange}
          collapsed={sidebarCollapsed}
          onToggle={handleToggleSidebar}
          settingsOpen={settingsOpen}
          onToggleSettings={handleToggleSettings}
          quickAccess={quickAccess}
          onOpenSwitcher={canSwitch ? () => setSwitcherOpen(true) : undefined}
        />
      </aside>
      <main ref={mainRef} tabIndex={-1} className="min-w-0 outline-none xl:min-h-0 xl:overflow-hidden">
        {children}
      </main>
      {switcherOpen && quickAccess && (
        <TemplateSwitcher
          templates={quickAccess.templates}
          isPinned={quickAccess.isPinned}
          onTogglePin={quickAccess.togglePin}
          onSelect={selectTemplate}
          onClose={() => setSwitcherOpen(false)}
          messages={messages.quickAccess}
        />
      )}
    </div>
  )
}

const focusableSelector = 'input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'

function templateHref (target: EventTarget): string | null {
  const link = target instanceof Element ? target.closest('a[data-fk-nav-item]') : null
  return link?.getAttribute('href') ?? null
}

function focusNavigation (sidebar: HTMLElement | null) {
  const nav = sidebar?.querySelector('nav')
  const target = nav?.querySelector<HTMLElement>('[data-fk-nav-item][aria-current="page"]') ??
    nav?.querySelector<HTMLElement>('[data-fk-nav-item]') ??
    nav?.querySelector<HTMLElement>('[aria-current="page"]') ??
    nav?.querySelector<HTMLElement>(focusableSelector)
  target?.focus()
}

function focusContent (main: HTMLElement | null) {
  if (!main) return
  const region = main.querySelector<HTMLElement>('[data-fk-editor-content]') ?? main
  const target = region.querySelector<HTMLElement>(focusableSelector) ?? main
  target.focus()
}
