import type { TemplateDataValidationError } from '@/core/validation'
import type { ResolvedImage } from '@/core/template-data/resolve-image'
import type { ImageFieldScope, TemplateFieldKind } from '@/types'

export interface EditorMessages {
  templateEditor: string
  reset: string
  metadataLabel: string
  closeLabel: string
  generating: string
  downloadPng: string
  copyPng: string
  content: string
  preview: string
  actualSize: string
  fitToView: string
  variantLabel: string
  descriptionLabel: string
  marketingDescriptionLabel: string
  tagsLabel: string
  colorPickerLabel: string
  exportError: string
  exportAlert: string
  exportSuccess: string
  copySuccess: string
  dataError: string
  errorRequired: string
  errorInvalidNumber: string
  errorNumberTooSmall: string
  errorNumberTooLarge: string
  errorInvalidStep: string
  errorTextTooShort: string
  errorTextTooLong: string
  errorInvalidColor: string
  errorInvalidChoice: string
  errorInvalidBoolean: string
  imageSelect: string
  imageUploading: string
  imageLoadError: string
  imageUploadError: string
  imageTooLarge: string
  imageUrl: string
  imageUrlApply: string
  imageRemove: string
  imageRestore: string
  imageTargetLabel: string
  imageTargetSessionHint: string
  imageTargetVariant: string
  imageTargetDefault: string
  /** `{source}` is replaced by the value that takes precedence, such as `content.en.hero`. */
  imageTargetShadowed: string
  imageSaved: string
  imageSourceLabel: string
  imageSourceEdit: string
  imageSourceContent: string
  imageSourceVariantAsset: string
  imageSourceDefault: string
  imageSourceDefaultAsset: string
  imageSourceNone: string
}

export type ImageFieldLabels = Pick<EditorMessages, Extract<keyof EditorMessages, `image${string}`>>

/** Template file a session image can be saved to: `assets/<key>.<variant>.<ext>` or `assets/<key>.<ext>`. */
export type ImageFileTarget = 'variant' | 'default'

export interface ImageTargetOption {
  target: ImageFileTarget
  /** Value that would still win in the selected variant, such as `content.en.hero`. */
  shadowedBy?: string
}

export interface ImageFieldControls {
  labels: ImageFieldLabels
  source: ResolvedImage
  /** Code location of the current value, such as `content.en.hero`, when it comes from the definition. */
  sourceLocation?: string
  /** File targets for saving an uploaded session image; empty when files cannot be written. */
  targets: ImageTargetOption[]
  /** Stores the file as a session image in this browser. */
  onUpload: (file: File) => Promise<void>
  /** Writes the current session image to a template file. */
  onSave: (target: ImageFileTarget) => Promise<void>
  onReset: () => void
}

export interface TemplateField {
  key: string
  type: TemplateFieldKind
  required: boolean
  min?: number
  max?: number
  step?: number
  control?: 'input' | 'slider'
  minLength?: number
  maxLength?: number
  scope?: ImageFieldScope
  options?: readonly { value: string; label: string }[]
  label: string
  placeholder?: string
}

export interface EditorFieldProps {
  field: TemplateField
  value: string | number | boolean
  onChange: (value: string | number | boolean) => void
  error?: string
  onValidationError?: (error?: TemplateDataValidationError) => void
  image?: ImageFieldControls
  colorPickerLabel?: string
}
