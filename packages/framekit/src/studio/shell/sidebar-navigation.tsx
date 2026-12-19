'use client'

import { IconSearch, IconStack2, IconTag } from '@tabler/icons-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'

import { FrameKitNavigationTree } from '@/editor/navigation/framekit-navigation'
import type { TemplateNavigationNode } from '@/editor/navigation/navigation'
import type { FrameKitStudioMessages } from '@/studio/i18n/messages'
import { SidebarQuickAccess } from '@/studio/quick-access/sidebar-quick-access'
import type { StudioQuickAccess } from '@/studio/quick-access/use-template-quick-access'
import type { FrameKitStudioSection, StudioUser } from '@/studio/types'

type SidebarMessages = FrameKitStudioMessages['sidebar']
type SettingsMessages = FrameKitStudioMessages['settings']
type QuickAccessMessages = FrameKitStudioMessages['quickAccess']

function NavigationTabs ({ section, messages }: { section: FrameKitStudioSection, messages: SidebarMessages }) {
  const baseClasses = 'inline-flex h-8 items-center justify-center gap-1.5 rounded-md px-2 text-center text-xs font-bold transition-colors outline-none focus-visible:shadow-[inset_0_0_0_1px_rgb(200_247_217/0.6)]'
  const activeClasses = 'bg-fk-mint-200 text-fk-forest-400 shadow-sm'
  const inactiveClasses = 'text-fk-sage-200 hover:bg-white/5 hover:text-white'

  return (
    <div className="m-3 grid grid-cols-2 gap-1 rounded-lg border border-white/10 bg-black/20 p-1">
      <Link
        href="/editor"
        aria-current={section === 'editor' ? 'page' : undefined}
        className={`${baseClasses} ${section === 'editor' ? activeClasses : inactiveClasses}`}
      >
        <IconStack2 size={16} aria-hidden="true" />
        {messages.templatesLabel}
      </Link>
      <Link
        href="/brand"
        aria-current={section === 'brand' ? 'page' : undefined}
        className={`${baseClasses} ${section === 'brand' ? activeClasses : inactiveClasses}`}
      >
        <IconTag size={16} aria-hidden="true" />
        {messages.brandsLabel}
      </Link>
    </div>
  )
}

function SwitcherTrigger ({ messages, onOpen }: { messages: QuickAccessMessages, onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-keyshortcuts="Control+K Meta+K"
      className="mx-3 mb-3 inline-flex h-9 items-center gap-2 rounded-lg border border-white/10 bg-black/20 px-3 text-left text-[13px] text-fk-sage-200 transition-colors outline-none hover:border-white/20 hover:text-white focus-visible:shadow-[inset_0_0_0_1px_rgb(200_247_217/0.6)]"
    >
      <IconSearch size={15} aria-hidden="true" className="shrink-0" />
      <span className="flex-1 truncate">{messages.openLabel}</span>
      <kbd aria-hidden="true" className="rounded border border-white/15 px-1.5 font-sans text-[10px] font-bold text-fk-sage-300">Ctrl K</kbd>
    </button>
  )
}

export function SidebarNavigation ({ user, section, navigation, messages, settingsMessages, quickAccessMessages, quickAccess, onOpenSwitcher }: { user?: StudioUser, section: FrameKitStudioSection, navigation: readonly TemplateNavigationNode[], messages: SidebarMessages, settingsMessages: SettingsMessages, quickAccessMessages: QuickAccessMessages, quickAccess?: StudioQuickAccess, onOpenSwitcher?: () => void }) {
  const pathname = usePathname()
  const settingsLinks = [
    { href: '/settings/account', label: settingsMessages.account.title },
    { href: '/settings/tokens', label: settingsMessages.tokens.title },
    ...(user?.role === 'admin' ? [{ href: '/settings/users', label: settingsMessages.users.title }] : [])
  ]
  const settingsLinkBaseClasses = 'relative flex h-9 items-center rounded-md px-3 text-[13px] font-bold transition-colors outline-none focus-visible:bg-white/10 focus-visible:text-white focus-visible:shadow-[inset_0_0_0_1px_rgb(200_247_217/0.45)]'
  const activeSettingsLinkClasses = 'bg-white/10 text-white before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:rounded-full before:bg-fk-mint-200'
  const inactiveSettingsLinkClasses = 'text-fk-sage-200 hover:bg-white/5 hover:text-white'

  return (
    <>
      <NavigationTabs section={section} messages={messages} />
      {onOpenSwitcher && <SwitcherTrigger messages={quickAccessMessages} onOpen={onOpenSwitcher} />}
      {section === 'settings' && user && <nav aria-label={settingsMessages.navigationLabel} className="border-b border-white/10 px-3 pb-3">
        <div className="flex flex-col gap-px">
          {settingsLinks.map(({ href, label }) => {
            const active = pathname === href || (href === '/settings/users' && pathname.startsWith(`${href}/`))
            return <Link key={href} href={href} aria-current={active ? 'page' : undefined} className={`${settingsLinkBaseClasses} ${active ? activeSettingsLinkClasses : inactiveSettingsLinkClasses}`}>{label}</Link>
          })}
        </div>
      </nav>}
      {section !== 'settings' && <div data-fk-nav-scope="" className="studio-sidebar-scrollbar max-h-[38vh] overflow-y-auto border-t border-white/10 px-2 py-3 lg:max-h-none lg:min-h-0 lg:flex-1">
        {section === 'editor' && quickAccess && <SidebarQuickAccess quickAccess={quickAccess} messages={quickAccessMessages} />}
        <nav aria-label={messages.navigationLabel}>
          {navigation.length === 0
            ? <p className="px-3 py-4 text-sm text-fk-sage-300">{section === 'brand' ? messages.noBrands : messages.noTemplates}</p>
            : <FrameKitNavigationTree nodes={navigation} pathname={pathname} pin={section === 'editor' && quickAccess ? { isPinned: quickAccess.isPinned, onToggle: quickAccess.togglePin, label: (title, pinned) => (pinned ? quickAccessMessages.unpinLabel : quickAccessMessages.pinLabel).replace('{title}', title) } : undefined} />}
        </nav>
      </div>}
    </>
  )
}
