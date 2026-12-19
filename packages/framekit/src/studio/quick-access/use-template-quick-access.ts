'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'

import { humanizeSegment } from '@/editor/navigation/navigation'
import type { TemplateRegistryEntry } from '@/types'

export const recentTemplatesStorageKey = 'framekit:recent-templates:v1'
export const pinnedTemplatesStorageKey = 'framekit:pinned-templates:v1'
/** Extra history is kept so pinned or current templates can be skipped while still showing three entries. */
const storedRecentLimit = 10
const displayedRecentLimit = 3

/** Manifest-only template summary; building it never calls a template `load()`. */
export interface StudioTemplateLink {
  slug: string
  title: string
  /** Human-readable folder path, empty for templates at the root. */
  path: string
  href: string
}

export interface StudioQuickAccess {
  templates: readonly StudioTemplateLink[]
  pinned: readonly StudioTemplateLink[]
  recent: readonly StudioTemplateLink[]
  current?: StudioTemplateLink
  isPinned: (slug: string) => boolean
  togglePin: (slug: string) => void
}

type QuickAccessInput = {
  templates: readonly Pick<TemplateRegistryEntry, 'slug' | 'segments' | 'meta'>[]
  /** Slug in the current editor URL, excluded from the recent list even while it loads. */
  currentSlug?: string
  /** Slug of a template that finished loading successfully; only these are recorded. */
  loadedSlug?: string
}

export function useTemplateQuickAccess ({ templates, currentSlug, loadedSlug }: QuickAccessInput): StudioQuickAccess {
  const [recentSlugs, setRecentSlugs] = useState<readonly string[]>([])
  const [pinnedSlugs, setPinnedSlugs] = useState<readonly string[]>([])

  // Storage is read after mount so server and client render the same markup.
  useEffect(() => {
    setRecentSlugs(readSlugs(recentTemplatesStorageKey))
    setPinnedSlugs(readSlugs(pinnedTemplatesStorageKey))
  }, [])

  useEffect(() => {
    if (!loadedSlug) return
    // Read storage again instead of trusting state so a visit is never recorded over unhydrated history.
    const next = [loadedSlug, ...readSlugs(recentTemplatesStorageKey).filter((slug) => slug !== loadedSlug)].slice(0, storedRecentLimit)
    writeSlugs(recentTemplatesStorageKey, next)
    setRecentSlugs(next)
  }, [loadedSlug])

  const togglePin = useCallback((slug: string) => {
    const stored = readSlugs(pinnedTemplatesStorageKey)
    const next = stored.includes(slug) ? stored.filter((pinned) => pinned !== slug) : [...stored, slug]
    writeSlugs(pinnedTemplatesStorageKey, next)
    setPinnedSlugs(next)
  }, [])

  const links = useMemo(() => templates.map(toTemplateLink), [templates])

  return useMemo(() => {
    const bySlug = new Map(links.map((link) => [link.slug, link]))
    const resolve = (slugs: readonly string[]) => slugs.flatMap((slug) => bySlug.get(slug) ?? [])
    const pinned = resolve(pinnedSlugs)
    const pinnedSet = new Set(pinned.map((link) => link.slug))
    const recent = resolve(recentSlugs.filter((slug) => slug !== currentSlug && !pinnedSet.has(slug))).slice(0, displayedRecentLimit)

    return {
      templates: links,
      pinned,
      recent,
      current: currentSlug ? bySlug.get(currentSlug) : undefined,
      isPinned: (slug: string) => pinnedSet.has(slug),
      togglePin
    }
  }, [links, pinnedSlugs, recentSlugs, currentSlug, togglePin])
}

function toTemplateLink ({ slug, segments, meta }: Pick<TemplateRegistryEntry, 'slug' | 'segments' | 'meta'>): StudioTemplateLink {
  return {
    slug,
    title: meta.title,
    path: segments.slice(0, -1).map(humanizeSegment).join(' / '),
    href: `/editor/${slug}`
  }
}

function readSlugs (key: string): string[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
    if (!Array.isArray(parsed)) return []
    return [...new Set(parsed.filter((slug): slug is string => typeof slug === 'string' && slug.length > 0))]
  } catch {
    // Stored history is optional and untrusted.
    return []
  }
}

function writeSlugs (key: string, slugs: readonly string[]) {
  try {
    localStorage.setItem(key, JSON.stringify(slugs))
  } catch {
    // Studio must keep working when storage is unavailable.
  }
}
