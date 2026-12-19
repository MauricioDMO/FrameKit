'use client'

import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'

import { FrameKitEditor } from '@/editor/framekit-editor'
import { manifestToNavigation } from '@/editor/navigation/navigation'
import type { TemplateRegistryEntry } from '@/types'
import { FrameKitBrandCatalog } from './brand/brand-catalog'
import { useFrameKitLocale } from './i18n/locale-provider'
import { useTemplateQuickAccess } from './quick-access/use-template-quick-access'
import { FrameKitStudioShell } from './shell/framekit-studio-shell'
import { EmptyState, LoadingState, MessageState, NotFoundState } from './states/studio-states'
import type { FrameKitStudioBrand, FrameKitStudioProps, FrameKitStudioSection } from './types'
import { useStudioResource } from './resource/use-studio-resource'
import { FrameKitStudioSettings } from './settings/studio-settings'

const emptyTemplates: readonly TemplateRegistryEntry[] = []
const emptyBrands: readonly FrameKitStudioBrand[] = []

export function FrameKitStudio ({ templates = emptyTemplates, brands = emptyBrands, user }: FrameKitStudioProps) {
  // Read the slug from the URL, not route params: the sidebar switches templates with history.pushState,
  // which updates usePathname without re-rendering the server page that provides the params.
  const pathname = usePathname()
  const slug = slugFromPathname(pathname)
  const section: FrameKitStudioSection = pathname === '/brand' || pathname.startsWith('/brand/')
    ? 'brand'
    : pathname === '/settings' || pathname.startsWith('/settings/')
      ? 'settings'
      : 'editor'
  const { locale, setLocale, messages } = useFrameKitLocale()
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [currentUser, setCurrentUser] = useState(user)

  useEffect(() => {
    setCurrentUser(user)
  }, [user])

  const navigation = section === 'brand'
    ? manifestToNavigation(brands, '/brand')
    : section === 'editor'
      ? manifestToNavigation(templates, '/editor')
      : []
  const loadState = useStudioResource({ slug, section, templates, brands })
  const quickAccess = useTemplateQuickAccess({
    templates,
    currentSlug: section === 'editor' ? slug : undefined,
    loadedSlug: loadState.status === 'ready' && loadState.kind === 'template' ? loadState.entry.slug : undefined
  })

  function toggleSidebar () {
    setSidebarCollapsed((collapsed) => !collapsed)
  }

  function updateUser (nextUser: NonNullable<typeof user>) {
    setCurrentUser((current) => current?.id === nextUser.id ? nextUser : current)
  }

  let content: ReactNode
  if (section === 'settings') content = currentUser ? <FrameKitStudioSettings user={currentUser} locale={locale} messages={messages.settings} onUserChange={updateUser} /> : null
  else if (!slug) content = <EmptyState section={section} messages={messages} />
  else if (loadState.status === 'loading') content = <LoadingState label={section === 'brand' ? messages.brand.loadingLabel : messages.editor.loadingLabel} />
  else if (loadState.status === 'ready' && loadState.kind === 'template') content = <FrameKitEditor key={slug} template={loadState.entry} definition={loadState.definition} messages={messages.editor} sidebarCollapsed={sidebarCollapsed} />
  else if (loadState.status === 'ready' && loadState.kind === 'brand') content = <FrameKitBrandCatalog title={loadState.component.title} description={loadState.component.description} preview={loadState.preview} messages={messages.brand} />
  else if (loadState.status === 'invalid') content = <MessageState>{messages.editor.invalidDefinition}</MessageState>
  else if (loadState.status === 'error') content = <MessageState>{loadState.kind === 'brand' ? messages.brand.loadError : messages.editor.loadError}</MessageState>
  else content = <NotFoundState section={section} messages={messages} />

  return (
    <FrameKitStudioShell user={currentUser} section={section} navigation={navigation} messages={messages} locale={locale} onLocaleChange={setLocale} sidebarCollapsed={sidebarCollapsed} onToggleSidebar={toggleSidebar} quickAccess={quickAccess}>
      {content}
    </FrameKitStudioShell>
  )
}

function slugFromPathname (pathname: string): string | undefined {
  const segments = pathname.split('/').filter(Boolean).slice(1)
  if (segments.length === 0) return undefined
  try {
    return segments.map(decodeURIComponent).join('/')
  } catch {
    return segments.join('/')
  }
}
