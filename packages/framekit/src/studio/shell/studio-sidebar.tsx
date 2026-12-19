'use client'

import { IconLayoutSidebarLeftCollapse, IconLayoutSidebarLeftExpand, IconSearch } from '@tabler/icons-react'

import type { TemplateNavigationNode } from '@/editor/navigation/navigation'
import type { FrameKitLocale, FrameKitStudioMessages } from '@/studio/i18n/messages'
import type { StudioQuickAccess } from '@/studio/quick-access/use-template-quick-access'
import type { FrameKitStudioSection, StudioUser } from '@/studio/types'
import { FrameKitLogo } from './framekit-logo'
import { SidebarFooter } from './sidebar-footer'
import { SidebarNavigation } from './sidebar-navigation'

type SidebarMessages = FrameKitStudioMessages['sidebar']

type StudioSidebarProps = {
  user?: StudioUser
  section: FrameKitStudioSection
  navigation: readonly TemplateNavigationNode[]
  messages: FrameKitStudioMessages
  locale: FrameKitLocale
  onLocaleChange: (locale: FrameKitLocale) => void
  collapsed: boolean
  onToggle: () => void
  settingsOpen: boolean
  onToggleSettings: () => void
  quickAccess?: StudioQuickAccess
  /** Opens the template switcher; omitted when there are no templates to switch to. */
  onOpenSwitcher?: () => void
}

function SidebarCollapsed ({ messages, switcherLabel, onToggleSidebar, onOpenSwitcher }: { messages: SidebarMessages, switcherLabel: string, onToggleSidebar: () => void, onOpenSwitcher?: () => void }) {
  return (
    <>
      <button
        type="button"
        onClick={onToggleSidebar}
        aria-label={messages.expandLabel}
        title={`${messages.expandLabel} (Ctrl+B)`}
        aria-keyshortcuts="Control+B Meta+B"
        className="inline-flex h-20.5 w-full shrink-0 items-center justify-center border-b border-white/10 text-fk-mint-200 transition hover:bg-white/5 outline-none focus-visible:bg-white/10"
      >
        <span className="flex size-10 items-center justify-center rounded-lg border border-white/20 bg-white/10">
          <IconLayoutSidebarLeftExpand size={18} />
        </span>
      </button>
      {onOpenSwitcher && (
        <button
          type="button"
          onClick={onOpenSwitcher}
          aria-label={switcherLabel}
          title={`${switcherLabel} (Ctrl+K)`}
          aria-keyshortcuts="Control+K Meta+K"
          className="mx-auto mt-3 hidden size-10 shrink-0 items-center justify-center rounded-lg text-fk-mint-200 transition outline-none hover:bg-white/10 focus-visible:shadow-[inset_0_0_0_1px_rgb(200_247_217/0.6)] lg:inline-flex"
        >
          <IconSearch size={18} />
        </button>
      )}
      <div className="hidden min-h-0 flex-1 items-center justify-center overflow-hidden lg:flex">
        <span aria-hidden="true" className="-rotate-90 whitespace-nowrap text-[10px] font-black tracking-[0.28em] text-fk-sage-300 select-none">
          F R A M E K I T
        </span>
      </div>
    </>
  )
}

function SidebarHeader ({ messages, onToggleSidebar }: { messages: SidebarMessages, onToggleSidebar: () => void }) {
  return (
    <header className="flex h-20.5 shrink-0 items-center gap-3 border-b border-white/10 px-5">
      <div className="flex min-w-0 items-center gap-3">
        <FrameKitLogo aria-hidden="true" className="size-10 text-white" />
        <div>
          <p className="font-black tracking-[-0.02em]">FrameKit</p>
          <p className="mt-0.5 text-[11px] tracking-[0.16em] text-fk-sage-300 uppercase">
            {messages.workshop}
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={onToggleSidebar}
        aria-label={messages.collapseLabel}
        title={`${messages.collapseLabel} (Ctrl+B)`}
        aria-keyshortcuts="Control+B Meta+B"
        className="ml-auto inline-flex size-10 shrink-0 items-center justify-center rounded-lg text-fk-mint-200 transition-colors outline-none hover:bg-white/10 focus-visible:shadow-[inset_0_0_0_1px_rgb(200_247_217/0.6)]"
      >
        <IconLayoutSidebarLeftCollapse size={18} />
      </button>
    </header>
  )
}

export function StudioSidebar ({
  user,
  section,
  navigation,
  messages,
  locale,
  onLocaleChange,
  collapsed,
  onToggle,
  settingsOpen,
  onToggleSettings,
  quickAccess,
  onOpenSwitcher
}: StudioSidebarProps) {
  const sidebarMessages = messages.sidebar

  if (collapsed) return <SidebarCollapsed messages={sidebarMessages} switcherLabel={messages.quickAccess.openLabel} onToggleSidebar={onToggle} onOpenSwitcher={onOpenSwitcher} />

  return (
    <>
      <SidebarHeader messages={sidebarMessages} onToggleSidebar={onToggle} />
      <SidebarNavigation user={user} section={section} navigation={navigation} messages={sidebarMessages} settingsMessages={messages.settings} quickAccessMessages={messages.quickAccess} quickAccess={quickAccess} onOpenSwitcher={onOpenSwitcher} />
      <SidebarFooter user={user} messages={sidebarMessages} locale={locale} onLocaleChange={onLocaleChange} settingsOpen={settingsOpen} onToggleSettings={onToggleSettings} />
    </>
  )
}
