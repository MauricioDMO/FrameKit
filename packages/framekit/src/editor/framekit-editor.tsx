'use client'

import { useCallback, useEffect, useState } from 'react'
import type { ReactNode } from 'react'

import { resolveImageValue, type ImageValueSource } from '@/core/template-data/resolve-image'
import { resolveTemplateData } from '@/core/template-data/resolve-template-data'
import { validateTemplateData } from '@/core/validation'
import type { TemplateDataValidationError } from '@/core/validation'
import type { ImageFieldDescriptor, InferTemplateData, TemplateAssetManifest, TemplateBase, TemplateRegistryEntry, TemplateRenderProps } from '@/types'
import { EditorHeader } from './components/editor-header'
import { EditorControls } from './controls/editor-controls'
import { TemplateCanvas } from './components/template-canvas'
import { TemplateMetadataDialog } from './components/template-metadata-dialog'
import { TemplatePreview } from './components/template-preview'
import { copyTemplate, ExportValidationError, exportTemplate } from './export/export-template'
import { useEditorState } from './state/use-editor-state'
import { toast } from './toast'
import type { EditorMessages, ImageFieldControls, ImageFileTarget, ImageTargetOption } from './types'
import { translateValidationError } from './validation'

interface FrameKitEditorProps<Definition extends TemplateBase> {
  template: TemplateRegistryEntry
  definition: Definition & {
    render(props: TemplateRenderProps<Definition>): ReactNode
  }
  messages: EditorMessages
  sidebarCollapsed?: boolean
}

const imageSavedKey = 'framekit:image-saved'
const maxImageBytes = 8_000_000
const uploadTypes = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
const dataUrlPattern = /^data:(image\/(?:png|jpeg|webp|gif));base64,(.+)$/

function readFileAsDataUrl (file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error ?? new Error('Could not read image'))
    reader.readAsDataURL(file)
  })
}

/** Code location of an image value that comes from the template definition. */
function sourceLocation (key: string, variant: string, source: ImageValueSource): string | undefined {
  if (source === 'content') return `content.${variant}.${key}`
  if (source === 'default') return `fields.${key}.defaultValue`
}

/** Template files a session image can be saved to; files can only be written while developing. */
function imageTargets (definition: TemplateBase, key: string, variant: string, assets: TemplateAssetManifest): ImageTargetOption[] {
  const targets: ImageTargetOption[] = []
  if (process.env.NODE_ENV === 'production') return targets

  const field = definition.fields[key] as ImageFieldDescriptor
  const content = definition.content[variant]?.[key]
  const contentLocation = typeof content === 'string' ? `content.${variant}.${key}` : undefined
  const variantAsset = field.scope === 'common' ? undefined : assets.variants[variant]?.[key]
  const variantAssetPath = variantAsset === undefined ? undefined : resolveImageValue(definition, key, variant, {}, assets).path

  if (field.scope !== 'common') {
    targets.push({ target: 'variant', ...(contentLocation === undefined ? {} : { shadowedBy: contentLocation }) })
  }
  const defaultShadow = contentLocation ?? variantAssetPath ?? (field.defaultValue ? `fields.${key}.defaultValue` : undefined)
  targets.push({ target: 'default', ...(defaultShadow === undefined ? {} : { shadowedBy: defaultShadow }) })
  return targets
}

export function FrameKitEditor<Definition extends TemplateBase> ({ template, definition, messages, sidebarCollapsed = false }: FrameKitEditorProps<Definition>) {
  const { slug, assets } = template
  const [exporting, setExporting] = useState(false)
  const [metadataOpen, setMetadataOpen] = useState(false)
  const [reloadPending, setReloadPending] = useState(false)
  const { selectedVariant, userEdits, errors, setErrors, changeVariant, clearVariant, changeField, resetField, resetVersion } = useEditorState(slug, definition)

  // Reload after the editor state, without the replaced session image, has been persisted.
  useEffect(() => {
    if (!reloadPending) return
    sessionStorage.setItem(imageSavedKey, '1')
    window.location.reload()
  }, [reloadPending])

  // The confirmation is shown after the reload so it is not lost with the page.
  useEffect(() => {
    if (sessionStorage.getItem(imageSavedKey) === null) return
    sessionStorage.removeItem(imageSavedKey)
    toast.success(messages.imageSaved, { closeLabel: messages.closeLabel, position: 'top-center' })
  }, [messages])
  const hasMetadata = template.meta.description !== undefined || template.meta.marketingDescription !== undefined || (template.meta.tags?.length ?? 0) > 0
  const closeMetadata = useCallback(() => setMetadataOpen(false), [])

  let resolvedData: InferTemplateData<Definition>
  try {
    resolvedData = resolveTemplateData(definition, selectedVariant, userEdits as Partial<InferTemplateData<Definition>> & Record<string, string | number | boolean>, assets)
  } catch {
    return <div role="alert" className="flex min-h-[60vh] items-center justify-center p-8 text-fk-forest-400 dark:text-fk-sage-100">{messages.dataError}</div>
  }

  function changeFieldValidation (key: string, error?: TemplateDataValidationError) {
    setErrors((current) => {
      if (!error) {
        if (!current[key]) return current
        const next = { ...current }
        delete next[key]
        return next
      }
      return { ...current, [key]: translateValidationError(error, messages) }
    })
  }

  async function uploadImage (key: string, file: File): Promise<void> {
    try {
      if (!uploadTypes.has(file.type)) throw new Error(`Unsupported image type ${file.type}`)
      if (file.size > maxImageBytes) {
        setErrors((current) => ({ ...current, [key]: messages.imageTooLarge }))
        return
      }
      changeField(key, await readFileAsDataUrl(file))
    } catch (error) {
      setErrors((current) => ({ ...current, [key]: messages.imageUploadError }))
      throw error
    }
  }

  async function saveImage (key: string, target: ImageFileTarget): Promise<void> {
    try {
      const sessionImage = dataUrlPattern.exec(String(userEdits[key] ?? ''))
      if (!sessionImage) throw new Error('Only session images can be saved to the template')

      const response = await fetch('/framekit/assets', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          templateSlug: slug,
          target,
          variant: selectedVariant,
          fieldKey: key,
          mimeType: sessionImage[1],
          data: sessionImage[2]
        })
      })

      if (!response.ok) throw new Error(`Asset upload failed with ${response.status}`)
      // A session image would hide the saved file.
      resetField(key)
      setReloadPending(true)
    } catch (error) {
      setErrors((current) => ({ ...current, [key]: messages.imageUploadError }))
      throw error
    }
  }

  function imageControls (key: string): ImageFieldControls {
    const source = resolveImageValue(definition, key, selectedVariant, userEdits, assets)
    return {
      labels: messages,
      source,
      sourceLocation: sourceLocation(key, selectedVariant, source.source),
      targets: imageTargets(definition, key, selectedVariant, assets),
      onUpload: (file) => uploadImage(key, file),
      onSave: (target) => saveImage(key, target),
      onReset: () => resetField(key)
    }
  }

  async function runExport (action: () => Promise<void>, successMessage: string) {
    if (exporting) return

    function focusField (key: string) {
      const fieldContainer = Array.from(document.querySelectorAll<HTMLElement>('[data-field-key]')).find((candidate) => candidate.dataset.fieldKey === key)
      const visibleControl = fieldContainer?.querySelector<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>('textarea, select, input:not(.sr-only)')
      const control = visibleControl ?? fieldContainer?.querySelector<HTMLInputElement>('input')
      control?.focus()
    }

    function showValidationErrors (validationErrors: Record<string, TemplateDataValidationError>) {
      setErrors((current) => ({ ...current, ...Object.fromEntries(Object.entries(validationErrors).map(([key, error]) => [key, translateValidationError(error, messages)])) }))
      const firstErrorKey = Object.keys(validationErrors)[0]
      if (firstErrorKey !== undefined) focusField(firstErrorKey)
    }

    const validationErrors = validateTemplateData(definition, resolvedData)
    if (Object.keys(validationErrors).length > 0) {
      showValidationErrors(validationErrors)
      return
    }

    const toastOptions = { closeLabel: messages.closeLabel, position: 'top-center' as const }

    try {
      setExporting(true)
      await action()
      toast.success(successMessage, toastOptions)
    } catch (error) {
      if (error instanceof ExportValidationError) {
        showValidationErrors(error.fields)
        return
      }
      console.error(messages.exportError, error)
      toast.error(messages.exportAlert, toastOptions)
    } finally {
      setExporting(false)
    }
  }

  function exportPng () {
    return runExport(() => exportTemplate(slug, selectedVariant, userEdits), messages.exportSuccess)
  }

  function copyPng () {
    return runExport(() => copyTemplate(slug, selectedVariant, userEdits), messages.copySuccess)
  }

  return (
    <div className="flex min-h-screen flex-col text-fk-forest-400 dark:text-fk-sage-100 xl:h-full xl:min-h-0">
      <EditorHeader
        title={template.meta.title}
        messages={messages}
        hasMetadata={hasMetadata}
        exporting={exporting}
        onOpenMetadata={() => setMetadataOpen(true)}
        onExport={exportPng}
        onCopy={copyPng}
      />
      <div className={`grid min-h-0 flex-1 gap-4 p-4 ${sidebarCollapsed ? 'xl:grid-cols-[400px_1fr]' : 'xl:grid-cols-[300px_1fr]'} xl:overflow-hidden`}>
        <EditorControls
          key={resetVersion}
          definition={definition}
          messages={messages}
          selectedVariant={selectedVariant}
          data={resolvedData}
          errors={errors}
          onVariantChange={changeVariant}
          onReset={clearVariant}
          onFieldChange={changeField}
          onFieldValidationError={changeFieldValidation}
          imageControls={imageControls}
        />
        <TemplatePreview
          width={definition.width}
          height={definition.height}
          label={messages.preview}
          actualSizeLabel={messages.actualSize}
          fitToViewLabel={messages.fitToView}
        >
          <TemplateCanvas<Definition>
            definition={definition}
            data={resolvedData}
            assets={assets}
            variant={selectedVariant as TemplateRenderProps<Definition>['variant']}
          />
        </TemplatePreview>
      </div>
      <TemplateMetadataDialog
        open={metadataOpen}
        meta={template.meta}
        messages={messages}
        onClose={closeMetadata}
      />
    </div>
  )
}
