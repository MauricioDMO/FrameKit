'use client'

import { IconChevronRight, IconFolder, IconFolderOpen, IconPhoto, IconPin, IconPinFilled } from '@tabler/icons-react'
import Link from 'next/link'
import { useEffect, useLayoutEffect, useState } from 'react'
import type { KeyboardEvent } from 'react'

import type { TemplateNavigationNode } from './navigation'

const navigationStorageKey = 'framekit:navigation:v1'
const itemSelector = '[data-fk-nav-item]'
const folderSelector = '[data-fk-nav-folder]'
/** A per-row action button, such as a pin toggle, placed next to an item in the same parent. */
const actionSelector = '[data-fk-nav-action]'
const itemBaseClasses = 'relative flex h-8 items-center gap-2 rounded-md pr-2 text-left text-[13px] transition-colors outline-none focus-visible:bg-white/10 focus-visible:text-white focus-visible:shadow-[inset_0_0_0_1px_rgb(200_247_217/0.45)]'
const useNavigationEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect
type NavigationState = Record<string, boolean>

/** Optional pin toggle rendered to the right of each template item. */
export interface NavigationPinControl {
  isPinned: (slug: string) => boolean
  onToggle: (slug: string) => void
  label: (title: string, pinned: boolean) => string
}

export function FrameKitNavigation ({
  node,
  level = 0,
  pathname
}: {
  node: TemplateNavigationNode
  level?: number
  pathname?: string
}) {
  return <FrameKitNavigationTree nodes={[node]} level={level} pathname={pathname} />
}

export function FrameKitNavigationTree ({
  nodes,
  level = 0,
  pathname,
  pin
}: {
  nodes: readonly TemplateNavigationNode[]
  level?: number
  pathname?: string
  pin?: NavigationPinControl
}) {
  const [expandedById, setExpandedById] = useState<NavigationState | null>(null)

  useNavigationEffect(() => {
    setExpandedById(readNavigationState())
  }, [])

  function toggleFolder (id: string) {
    setExpandedById((current) => {
      if (!current) return current

      const next = { ...current, [id]: !(current[id] ?? true) }
      persistNavigationState(next)
      return next
    })
  }

  if (!expandedById) return null

  return (
    <div onKeyDown={handleNavigationKeyDown}>
      {nodes.map((node) => (
        <NavigationNode
          key={node.id}
          node={node}
          level={level}
          pathname={pathname}
          expandedById={expandedById}
          onToggleFolder={toggleFolder}
          pin={pin}
        />
      ))}
    </div>
  )
}

function parentFolderButton (item: HTMLElement): HTMLElement | null {
  const ownFolder = item.closest(folderSelector)
  const folder = item.tagName === 'BUTTON' ? ownFolder?.parentElement?.closest(folderSelector) : ownFolder
  return folder?.querySelector<HTMLElement>(`:scope > ${itemSelector}`) ?? null
}

/**
 * Arrow keys move through visible items; right/left open or close folders like a file tree.
 * Inside a `data-fk-nav-scope` container, items outside the tree (such as pinned and recent
 * templates) join the same arrow-key sequence. Right moves from a template to its row action,
 * Left returns to the template, and Up/Down move between the actions of neighboring rows.
 */
export function handleNavigationKeyDown (event: KeyboardEvent<HTMLElement>) {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
  const target = event.target as HTMLElement
  const scope = event.currentTarget.closest<HTMLElement>('[data-fk-nav-scope]') ?? event.currentTarget
  if (target.matches(actionSelector)) return handleActionKeyDown(event, target, scope)
  if (!target.matches(itemSelector)) return

  const items = Array.from(scope.querySelectorAll<HTMLElement>(itemSelector))
  const index = items.indexOf(target)
  const isFolder = target.tagName === 'BUTTON'
  const expanded = target.getAttribute('aria-expanded') === 'true'
  let next: HTMLElement | null | undefined

  switch (event.key) {
    case 'ArrowDown': next = items[index + 1]; break
    case 'ArrowUp': next = items[index - 1]; break
    case 'Home': next = items[0]; break
    case 'End': next = items[items.length - 1]; break
    case 'ArrowRight':
      if (!isFolder) next = target.parentElement?.querySelector<HTMLElement>(`:scope > ${actionSelector}`)
      else if (!expanded) target.click()
      else next = items[index + 1] && parentFolderButton(items[index + 1]) === target ? items[index + 1] : undefined
      break
    case 'ArrowLeft':
      if (isFolder && expanded && target.dataset.fkNavLocked !== 'true') target.click()
      else next = parentFolderButton(target)
      break
    default: return
  }

  event.preventDefault()
  next?.focus()
}

function handleActionKeyDown (event: KeyboardEvent<HTMLElement>, target: HTMLElement, scope: HTMLElement) {
  const actions = Array.from(scope.querySelectorAll<HTMLElement>(actionSelector))
  const index = actions.indexOf(target)
  let next: HTMLElement | null | undefined

  switch (event.key) {
    case 'ArrowDown': next = actions[index + 1]; break
    case 'ArrowUp': next = actions[index - 1]; break
    case 'Home': next = actions[0]; break
    case 'End': next = actions[actions.length - 1]; break
    case 'ArrowLeft': next = target.parentElement?.querySelector<HTMLElement>(`:scope > ${itemSelector}`); break
    case 'ArrowRight': break
    default: return
  }

  event.preventDefault()
  next?.focus()
}

function readNavigationState (): NavigationState {
  try {
    const stored = localStorage.getItem(navigationStorageKey)
    if (!stored) return {}

    const parsed = JSON.parse(stored)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    return Object.fromEntries(Object.entries(parsed).filter(([, value]) => typeof value === 'boolean')) as NavigationState
  } catch {
    // Stored navigation state is optional and untrusted.
    return {}
  }
}

function persistNavigationState (state: NavigationState) {
  try {
    localStorage.setItem(navigationStorageKey, JSON.stringify(state))
  } catch {
    // Navigation must continue working when storage is unavailable.
  }
}

function NavigationNode ({
  node,
  level,
  pathname,
  expandedById,
  onToggleFolder,
  pin
}: {
  node: TemplateNavigationNode
  level: number
  pathname?: string
  expandedById: NavigationState
  onToggleFolder: (id: string) => void
  pin?: NavigationPinControl
}) {
  if (node.type === 'template') {
    const selected = pathname === node.href
    const link = (
      <Link
        href={node.href}
        aria-current={selected ? 'page' : undefined}
        data-fk-nav-item=""
        title={node.title}
        className={`${itemBaseClasses} min-w-0 ${pin ? 'flex-1' : 'mb-px w-full'} ${
          selected
            ? `${pin ? '' : 'bg-white/10'} font-bold text-white before:absolute before:inset-y-1.5 before:left-0 before:w-0.5 before:rounded-full before:bg-fk-mint-200`
            : `${pin ? '' : 'hover:bg-white/5'} text-fk-sage-200 hover:text-white`
        }`}
        style={{ paddingLeft: 17 + level * 12 }}
      >
        <IconPhoto size={15} className={`shrink-0 ${selected ? 'text-fk-mint-200' : 'text-fk-sage-300'}`} aria-hidden="true" />
        <span className="truncate">{node.title}</span>
      </Link>
    )
    if (!pin) return link

    const pinned = pin.isPinned(node.slug)
    const label = pin.label(node.title, pinned)
    // Pinned and selected items keep the toggle visible; others reveal it on hover or keyboard focus.
    const visibility = pinned || selected ? '' : 'lg:opacity-0 lg:group-hover:opacity-100 lg:group-focus-within:opacity-100'
    return (
      // With a pin toggle, the row (not the link) carries the selected and hover backgrounds.
      <div className={`group mb-px flex items-center rounded-md transition-colors ${selected ? 'bg-white/10' : 'hover:bg-white/5'}`}>
        {link}
        <button
          type="button"
          onClick={() => pin.onToggle(node.slug)}
          data-fk-nav-action=""
          aria-label={label}
          aria-pressed={pinned}
          title={selected ? `${label} (Ctrl+Alt+P)` : label}
          className={`inline-flex size-8 shrink-0 items-center justify-center rounded-md transition outline-none hover:bg-white/10 hover:text-fk-mint-200 focus-visible:text-fk-mint-200 focus-visible:shadow-[inset_0_0_0_1px_rgb(200_247_217/0.45)] ${pinned ? 'text-fk-mint-200' : 'text-fk-sage-300'} ${visibility}`}
        >
          {pinned ? <IconPinFilled size={14} aria-hidden="true" /> : <IconPin size={14} aria-hidden="true" />}
        </button>
      </div>
    )
  }

  const open = expandedById[node.id] ?? true
  const locked = containsSelectedTemplate(node, pathname)
  return <NavigationFolder node={node} level={level} open={open || locked} locked={locked} onToggle={() => onToggleFolder(node.id)} pathname={pathname} expandedById={expandedById} onToggleFolder={onToggleFolder} pin={pin} />
}

function containsSelectedTemplate (node: Extract<TemplateNavigationNode, { type: 'folder' }>, pathname?: string): boolean {
  return node.children.some((child) => child.type === 'template' ? child.href === pathname : containsSelectedTemplate(child, pathname))
}

function NavigationFolder ({
  node,
  level,
  open,
  locked,
  onToggle,
  pathname,
  expandedById,
  onToggleFolder,
  pin
}: {
  node: Extract<TemplateNavigationNode, { type: 'folder' }>
  level: number
  open: boolean
  locked: boolean
  onToggle: () => void
  pathname?: string
  expandedById: NavigationState
  onToggleFolder: (id: string) => void
  pin?: NavigationPinControl
}) {
  return (
    <div data-fk-nav-folder="">
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        data-fk-nav-item=""
        data-fk-nav-locked={locked ? 'true' : undefined}
        className={`${itemBaseClasses} group mb-px w-full gap-1.5 font-semibold text-fk-sage-100 hover:bg-white/5 hover:text-white`}
        style={{ paddingLeft: 10 + level * 12 }}
      >
        <IconChevronRight
          size={14}
          aria-hidden="true"
          className={`shrink-0 text-fk-sage-300 transition-transform duration-150 group-hover:text-fk-sage-100 ${open ? 'rotate-90' : ''}`}
        />
        {open
          ? <IconFolderOpen size={16} aria-hidden="true" className="shrink-0 text-fk-mint-300" />
          : <IconFolder size={16} aria-hidden="true" className="shrink-0 text-fk-sage-300" />}
        <span className="truncate" title={node.title}>{node.title}</span>
      </button>

      {open && (
        <div className="relative">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-0 bottom-1 w-px bg-white/10"
            style={{ left: 17 + level * 12 }}
          />
          {node.children.map((child) => (
            <NavigationNode
              key={child.id}
              node={child}
              level={level + 1}
              pathname={pathname}
              expandedById={expandedById}
              onToggleFolder={onToggleFolder}
              pin={pin}
            />
          ))}
        </div>
      )}
    </div>
  )
}
