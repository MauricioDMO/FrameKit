'use client'

import { IconHistory, IconPin, IconPinFilled, IconPinnedOff } from '@tabler/icons-react'
import Link from 'next/link'
import { useId } from 'react'

import { handleNavigationKeyDown } from '@/editor/navigation/framekit-navigation'
import type { FrameKitStudioMessages } from '@/studio/i18n/messages'
import type { StudioQuickAccess, StudioTemplateLink } from './use-template-quick-access'

type QuickAccessMessages = FrameKitStudioMessages['quickAccess']

const itemClasses = 'relative flex h-8 min-w-0 flex-1 items-center gap-2 rounded-md pr-2 pl-[17px] text-left text-[13px] transition-colors outline-none focus-visible:bg-white/10 focus-visible:text-white focus-visible:shadow-[inset_0_0_0_1px_rgb(200_247_217/0.45)]'
const pinButtonClasses = 'inline-flex size-8 shrink-0 items-center justify-center rounded-md text-fk-sage-300 transition outline-none hover:bg-white/10 hover:text-fk-mint-200 focus-visible:text-fk-mint-200 focus-visible:shadow-[inset_0_0_0_1px_rgb(200_247_217/0.45)] lg:opacity-0 lg:group-hover:opacity-100 lg:focus-visible:opacity-100'

/** Pinned and recently viewed templates shown above the template tree. */
export function SidebarQuickAccess ({ quickAccess, messages }: { quickAccess: StudioQuickAccess, messages: QuickAccessMessages }) {
  const { pinned, recent, current, togglePin } = quickAccess
  if (pinned.length === 0 && recent.length === 0) return null

  return (
    // Arrow keys continue into the template tree below through the shared navigation scope.
    <div onKeyDown={handleNavigationKeyDown} className="flex flex-col gap-2 border-b border-white/10 pb-3 mb-3">
      {pinned.length > 0 && (
        <QuickAccessSection label={messages.pinnedLabel} icon={<IconPinFilled size={12} aria-hidden="true" />}>
          {pinned.map((template) => (
            <QuickAccessItem key={template.slug} template={template} current={template.slug === current?.slug} actionLabel={messages.unpinLabel.replace('{title}', template.title)} actionIcon={<IconPinnedOff size={15} aria-hidden="true" />} onAction={() => togglePin(template.slug)} />
          ))}
        </QuickAccessSection>
      )}
      {recent.length > 0 && (
        <QuickAccessSection label={messages.recentLabel} icon={<IconHistory size={12} aria-hidden="true" />}>
          {recent.map((template) => (
            <QuickAccessItem key={template.slug} template={template} current={false} actionLabel={messages.pinLabel.replace('{title}', template.title)} actionIcon={<IconPin size={15} aria-hidden="true" />} onAction={() => togglePin(template.slug)} />
          ))}
        </QuickAccessSection>
      )}
    </div>
  )
}

function QuickAccessSection ({ label, icon, children }: { label: string, icon: React.ReactNode, children: React.ReactNode }) {
  const headingId = useId()
  return (
    <section aria-labelledby={headingId}>
      <h2 id={headingId} className="mb-1 flex items-center gap-1.5 px-3 text-[10px] font-black tracking-[0.16em] text-fk-sage-300 uppercase">
        {icon}
        {label}
      </h2>
      <ul>{children}</ul>
    </section>
  )
}

function QuickAccessItem ({ template, current, actionLabel, actionIcon, onAction }: { template: StudioTemplateLink, current: boolean, actionLabel: string, actionIcon: React.ReactNode, onAction: () => void }) {
  return (
    <li className="group mb-px flex items-center gap-0.5">
      {/* data-fk-nav-item lets the shell open the template through history, like the tree. */}
      <Link
        href={template.href}
        data-fk-nav-item=""
        aria-current={current ? 'page' : undefined}
        title={template.path ? `${template.path} / ${template.title}` : template.title}
        className={`${itemClasses} ${current ? 'bg-white/10 font-bold text-white' : 'text-fk-sage-200 hover:bg-white/5 hover:text-white'}`}
      >
        <span className="truncate">{template.title}</span>
      </Link>
      <button type="button" onClick={onAction} data-fk-nav-action="" aria-label={actionLabel} title={actionLabel} className={pinButtonClasses}>
        {actionIcon}
      </button>
    </li>
  )
}
