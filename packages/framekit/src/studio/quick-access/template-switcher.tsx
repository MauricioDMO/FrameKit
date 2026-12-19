'use client'

import { IconPinFilled, IconSearch } from '@tabler/icons-react'
import { useEffect, useId, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'

import type { FrameKitStudioMessages } from '@/studio/i18n/messages'
import { isPinShortcut } from './shortcuts'
import type { StudioTemplateLink } from './use-template-quick-access'

type TemplateSwitcherProps = {
  templates: readonly StudioTemplateLink[]
  isPinned: (slug: string) => boolean
  onTogglePin: (slug: string) => void
  onSelect: (template: StudioTemplateLink) => void
  onClose: () => void
  messages: FrameKitStudioMessages['quickAccess']
}

/** Mount only while open: unmounting resets the query and restores the previously focused element. */
export function TemplateSwitcher ({ templates, isPinned, onTogglePin, onSelect, onClose, messages }: TemplateSwitcherProps) {
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const id = useId()
  const listboxId = `${id}-listbox`
  const results = filterTemplates(templates, query, isPinned)
  const active = results[Math.min(activeIndex, results.length - 1)]
  const optionId = (slug: string) => `${id}-option-${slug}`

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    inputRef.current?.focus()
    return () => previousFocus?.focus()
  }, [])

  useEffect(() => {
    if (active) document.getElementById(optionId(active.slug))?.scrollIntoView?.({ block: 'nearest' })
  })

  function handleKeyDown (event: KeyboardEvent<HTMLInputElement>) {
    if (isPinShortcut(event)) {
      event.preventDefault()
      if (active) onTogglePin(active.slug)
      return
    }
    if (event.altKey || event.ctrlKey || event.metaKey) return

    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp': {
        event.preventDefault()
        if (results.length === 0) return
        const current = Math.min(activeIndex, results.length - 1)
        const step = event.key === 'ArrowDown' ? 1 : -1
        setActiveIndex((current + step + results.length) % results.length)
        return
      }
      case 'Enter':
        event.preventDefault()
        if (active) onSelect(active)
        return
      case 'Escape':
        event.preventDefault()
        onClose()
        return
      case 'Tab':
        // The search field is the dialog's only focus stop; results are reached with the arrow keys.
        event.preventDefault()
    }
  }

  return (
    <div role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }} className="fixed inset-0 z-50 flex items-start justify-center bg-fk-forest-400/60 p-3 pt-[12vh] sm:p-5 sm:pt-[14vh]">
      <div role="dialog" aria-modal="true" aria-label={messages.dialogLabel} className="flex max-h-[70vh] w-full max-w-xl flex-col overflow-hidden rounded-lg border border-fk-ivory-400 bg-fk-ivory-100 shadow-lg dark:border-white/10 dark:bg-fk-forest-200">
        <div className="flex items-center gap-2 border-b border-fk-ivory-400 px-4 dark:border-white/10">
          <IconSearch size={18} aria-hidden="true" className="shrink-0 text-fk-sage-400 dark:text-fk-sage-200" />
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-label={messages.searchLabel}
            aria-expanded="true"
            aria-controls={listboxId}
            aria-autocomplete="list"
            aria-activedescendant={active ? optionId(active.slug) : undefined}
            autoComplete="off"
            spellCheck={false}
            placeholder={messages.searchPlaceholder}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              setActiveIndex(0)
            }}
            onKeyDown={handleKeyDown}
            className="h-12 min-w-0 flex-1 bg-transparent text-[15px] text-fk-forest-400 outline-none placeholder:text-fk-sage-400 dark:text-fk-sage-100 dark:placeholder:text-fk-sage-300"
          />
        </div>
        <ul id={listboxId} role="listbox" aria-label={messages.resultsLabel} className="min-h-0 flex-1 overflow-y-auto p-1.5">
          {results.map((template) => {
            const selected = template === active
            const pinned = isPinned(template.slug)
            return (
              <li
                key={template.slug}
                id={optionId(template.slug)}
                role="option"
                aria-selected={selected}
                // Keep focus in the search field while choosing with the pointer.
                onMouseDown={(event) => event.preventDefault()}
                onMouseMove={() => { if (!selected) setActiveIndex(results.indexOf(template)) }}
                onClick={() => onSelect(template)}
                className={`flex cursor-pointer items-center gap-3 rounded-md px-3 py-2 ${selected ? 'bg-fk-mint-200 text-fk-forest-400 dark:bg-white/10 dark:text-white' : 'text-fk-forest-400 dark:text-fk-sage-100'}`}
              >
                <span className="min-w-0 flex-1" title={template.path ? `${template.path} / ${template.title}` : template.title}>
                  <span className="block truncate text-sm font-bold">{template.title}</span>
                  {/* Long paths are clipped at the start so the closest folders stay visible. */}
                  <span dir="rtl" className={`block truncate text-left text-xs ${selected ? 'text-fk-forest-300 dark:text-fk-sage-200' : 'text-fk-sage-400 dark:text-fk-sage-300'}`}><bdi dir="ltr">{template.path || template.slug}</bdi></span>
                </span>
                {pinned && <IconPinFilled size={14} aria-label={messages.pinnedLabel} className="shrink-0 text-fk-sage-400 dark:text-fk-mint-200" />}
              </li>
            )
          })}
        </ul>
        {results.length === 0 && <p role="status" className="px-4 py-6 text-center text-sm [overflow-wrap:anywhere] text-fk-sage-400 dark:text-fk-sage-200">{messages.noResults.replace('{query}', query.trim())}</p>}
        <p className="border-t border-fk-ivory-400 px-4 py-2 text-[11px] text-fk-sage-400 dark:border-white/10 dark:text-fk-sage-300">{messages.hint}</p>
      </div>
    </div>
  )
}

/** Case-insensitive substring match on title, folder path, and slug; with no query, pinned templates come first. */
export function filterTemplates (templates: readonly StudioTemplateLink[], query: string, isPinned: (slug: string) => boolean): StudioTemplateLink[] {
  const needle = query.trim().toLowerCase()
  if (!needle) return [...templates.filter((template) => isPinned(template.slug)), ...templates.filter((template) => !isPinned(template.slug))]
  return templates.filter(({ title, path, slug }) => [title, path, slug].some((value) => value.toLowerCase().includes(needle)))
}
