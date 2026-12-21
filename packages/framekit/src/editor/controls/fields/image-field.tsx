import { IconLink, IconRotate, IconTrash, IconUpload } from '@tabler/icons-react'
import { useEffect, useState } from 'react'

import type { ImageValueSource } from '@/core/template-data/resolve-image'
import type { EditorFieldProps, ImageFieldLabels, ImageFileTarget, ImageTargetOption } from '@/editor/types'
import { controlClass } from './shared'

const acceptedTypes = 'image/png,image/jpeg,image/webp,image/gif'
const buttonClass = 'relative inline-flex min-w-0 cursor-pointer select-none items-center justify-center gap-1.5 rounded-lg border border-fk-ivory-400 bg-fk-ivory-100 px-2 py-1.5 text-xs font-bold text-fk-sage-400 transition hover:bg-fk-ivory-200 focus-visible:ring-3 focus-visible:ring-fk-mint-300/20 focus-visible:outline-none has-focus-visible:ring-3 has-focus-visible:ring-fk-mint-300/20 disabled:cursor-not-allowed disabled:opacity-50 has-disabled:cursor-not-allowed has-disabled:opacity-50 dark:border-white/15 dark:bg-fk-forest-200 dark:text-fk-sage-100 dark:hover:bg-fk-forest-100'
const hintClass = 'text-[11px] text-fk-sage-400 dark:text-fk-sage-200'

function sourceLabel (source: ImageValueSource, labels: ImageFieldLabels): string {
  switch (source) {
    case 'edit': return labels.imageSourceEdit
    case 'content': return labels.imageSourceContent
    case 'variant-asset': return labels.imageSourceVariantAsset
    case 'default': return labels.imageSourceDefault
    case 'default-asset': return labels.imageSourceDefaultAsset
    case 'none': return labels.imageSourceNone
  }
}

function SaveButton ({ option, labels, disabled, onSave }: { option: ImageTargetOption; labels: ImageFieldLabels; disabled: boolean; onSave: (target: ImageFileTarget) => void }) {
  const shadowed = option.shadowedBy !== undefined
  return (
    <button type="button" disabled={disabled || shadowed} onClick={() => onSave(option.target)} className={`${buttonClass} flex-col`}>
      <span>{option.target === 'variant' ? labels.imageTargetVariant : labels.imageTargetDefault}</span>
      {shadowed && <span className={`${hintClass} break-all font-normal`}>{labels.imageTargetShadowed.replace('{source}', option.shadowedBy!)}</span>}
    </button>
  )
}

export function ImageField ({ field, value, onChange, error, image }: EditorFieldProps) {
  const imageValue = typeof value === 'string' ? value : ''
  const [busy, setBusy] = useState(false)
  const [loadFailed, setLoadFailed] = useState(false)
  const [urlOpen, setUrlOpen] = useState(false)
  const [url, setUrl] = useState('')
  const imageErrorId = `${field.key}-image-error`
  const describedBy = [error && `${field.key}-error`, loadFailed && imageErrorId].filter(Boolean).join(' ') || undefined

  useEffect(() => {
    setLoadFailed(false)
  }, [imageValue])

  if (!image) return null
  const { labels, source, sourceLocation, targets } = image
  const sourceDetail = source.path ?? sourceLocation
  const isSessionImage = source.source === 'edit'
  const canSave = isSessionImage && imageValue.startsWith('data:') && targets.length > 0

  async function run (action: () => Promise<void>) {
    setBusy(true)
    try {
      await action()
    } catch {
      // The parent renders the field error after a failure.
    } finally {
      setBusy(false)
    }
  }

  function upload (file: File | undefined) {
    if (file && image) run(() => image.onUpload(file)).catch(() => {})
  }

  function applyUrl () {
    const trimmed = url.trim()
    if (trimmed === '') return
    onChange(trimmed)
    setUrl('')
    setUrlOpen(false)
  }

  return (
    <div className="space-y-2">
      <div
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault()
          upload(event.dataTransfer.files[0])
        }}
        className="overflow-hidden rounded-xl border border-fk-ivory-400 bg-fk-ivory-200 dark:border-white/15 dark:bg-fk-forest-200"
      >
        {imageValue && !loadFailed
          ? <img src={imageValue} alt="" onError={() => setLoadFailed(true)} className="block max-h-40 w-full object-contain" />
          : (
            <div id={loadFailed ? imageErrorId : undefined} role={loadFailed ? 'alert' : undefined} className="flex min-h-24 items-center justify-center px-3 text-xs text-fk-sage-400 dark:text-fk-sage-200">
              {loadFailed ? labels.imageLoadError : ''}
            </div>
            )}
      </div>

      <p className={hintClass}>
        {labels.imageSourceLabel}: <span className="font-bold">{sourceLabel(source.source, labels)}</span>
        {sourceDetail !== undefined && <> · <code className="break-all">{sourceDetail}</code></>}
      </p>

      <div className="flex flex-wrap gap-2 *:flex-auto">
        <label className={buttonClass}>
          <IconUpload size={14} aria-hidden="true" />
          <span>{busy ? labels.imageUploading : labels.imageSelect}</span>
          <input
            id={field.key}
            name={field.key}
            type="file"
            accept={acceptedTypes}
            disabled={busy}
            aria-label={field.label}
            aria-required={field.required}
            aria-invalid={error !== undefined}
            aria-describedby={describedBy}
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ''
              upload(file)
            }}
            className="sr-only"
          />
        </label>
        <button type="button" className={buttonClass} aria-expanded={urlOpen} onClick={() => setUrlOpen((open) => !open)}>
          <IconLink size={14} aria-hidden="true" />
          <span>{labels.imageUrl}</span>
        </button>
        {isSessionImage
          ? (
            <button type="button" className={buttonClass} onClick={image.onReset}>
              <IconRotate size={14} aria-hidden="true" />
              <span>{labels.imageRestore}</span>
            </button>
            )
          : !field.required && (
            <button type="button" className={buttonClass} disabled={imageValue === ''} onClick={() => onChange('')}>
              <IconTrash size={14} aria-hidden="true" />
              <span>{labels.imageRemove}</span>
            </button>
            )}
      </div>

      {urlOpen && (
        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            applyUrl()
          }}
        >
          <input type="text" inputMode="url" aria-label={labels.imageUrl} placeholder="https://" value={url} onChange={(event) => setUrl(event.target.value)} className={controlClass} />
          <button type="submit" className={buttonClass}>{labels.imageUrlApply}</button>
        </form>
      )}

      {canSave && (
        <div className="space-y-2 rounded-xl border border-dashed border-fk-ivory-400 p-2.5 dark:border-white/15">
          <p className={hintClass}>
            {labels.imageTargetSessionHint} <span className="font-bold">{labels.imageTargetLabel}:</span>
          </p>
          <div className="flex gap-2 *:flex-1">
            {targets.map((option) => (
              <SaveButton key={option.target} option={option} labels={labels} disabled={busy} onSave={(target) => { run(() => image.onSave(target)).catch(() => {}) }} />
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
