'use client'

import { IconMoon, IconSettings, IconSun } from '@tabler/icons-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'

import type { FrameKitLocale, FrameKitStudioMessages } from '@/studio/i18n/messages'
import type { StudioUser } from '@/studio/types'

type SidebarMessages = FrameKitStudioMessages['sidebar']

const THEME_TRANSITION_MS = 100
let themeTransitionTimer: number | undefined

type FrameKitStudioSettingsProps = {
  user?: StudioUser
  open: boolean
  locale: FrameKitLocale
  messages: SidebarMessages
  onLocaleChange: (locale: FrameKitLocale) => void
}

export function FrameKitStudioSettings ({ user, open, locale, messages, onLocaleChange }: FrameKitStudioSettingsProps) {
  const pathname = usePathname()
  const accountActive = pathname === '/settings/account'

  function toggleTheme () {
    const root = document.documentElement
    const dark = !root.classList.contains('dark')
    window.clearTimeout(themeTransitionTimer)
    root.classList.add('fk-theme-transition')
    root.classList.toggle('dark', dark)
    themeTransitionTimer = window.setTimeout(() => root.classList.remove('fk-theme-transition'), THEME_TRANSITION_MS)
    document.cookie = `theme=${dark ? 'dark' : 'light'}; path=/; max-age=31536000; samesite=lax`
  }

  if (!open) return null

  return (
    <div id="sidebar-settings" className="absolute inset-x-0 bottom-[calc(100%+0.75rem)] z-20 flex flex-col gap-2 rounded-lg border border-white/15 bg-fk-forest-300 p-2 text-fk-sage-200 shadow-lg">
      <label className="flex flex-col gap-1 text-[10px] font-bold tracking-[0.12em] text-fk-sage-300 uppercase">
        <span>{messages.languageLabel}</span>
        <select aria-label={messages.languageLabel} value={locale} onChange={(event) => onLocaleChange(event.target.value as FrameKitLocale)} className="studio-select studio-select--dark studio-select--settings min-h-10 rounded-lg border border-white/20 bg-white/10 px-3 py-1.5 text-sm font-bold tracking-normal text-white normal-case transition outline-none hover:bg-white/15 focus-visible:ring-2 focus-visible:ring-fk-mint-200">
          {Object.entries(messages.languageNames).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <button type="button" onClick={toggleTheme} aria-label={messages.themeToggleLabel} className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg border border-white/20 bg-white/10 px-3 text-sm font-bold text-fk-mint-200 transition hover:bg-white/15 outline-none focus-visible:ring-2 focus-visible:ring-fk-mint-200">
        <IconSun size={16} className="dark:hidden" />
        <IconMoon size={16} className="hidden dark:block" />
        {messages.themeToggleLabel}
      </button>
      {user && <Link
        href="/settings/account"
        aria-current={accountActive ? 'page' : undefined}
        className={`inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg border border-white/20 px-3 text-sm font-bold transition outline-none focus-visible:ring-2 focus-visible:ring-fk-mint-200 ${accountActive ? 'bg-fk-mint-200 text-fk-forest-400' : 'bg-white/10 text-fk-mint-200 hover:bg-white/15'}`}
      >
        <IconSettings size={16} aria-hidden="true" />
        {messages.settingsLabel}
      </Link>}
    </div>
  )
}
