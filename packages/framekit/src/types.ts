import type { ReactNode } from 'react'

export type TemplateFieldKind = 'text' | 'number' | 'color' | 'image' | 'choice' | 'boolean'

/**
 * @deprecated Name the asset file instead: `assets/<key>.<ext>` applies to every variant and
 * `assets/<key>.<variant>.<ext>` to one variant. `'common'` still ignores variant files.
 */
export type ImageFieldScope = 'common' | 'variant'

export interface BaseFieldDescriptor {
  label: string
  placeholder?: string
  required?: boolean
  defaultValue?: string
}

export interface TextFieldDescriptor extends BaseFieldDescriptor {
  kind: 'text'
  minLength?: number
  maxLength?: number
}

export interface ColorFieldDescriptor extends BaseFieldDescriptor {
  kind: 'color'
}

export interface NumberFieldDescriptor {
  kind: 'number'
  label: string
  placeholder?: string
  defaultValue: number
  min?: number
  max?: number
  step?: number
  control?: 'input' | 'slider'
}

export interface ImageFieldDescriptor {
  kind: 'image'
  label: string
  required?: boolean
  /**
   * Image used when neither an edit nor the variant content provides one: a template file such as
   * `'./assets/logo.svg'`, a root-relative public path such as `'/assets/logo.svg'`, or a URL.
   */
  defaultValue?: string
  /** @deprecated Name the asset file instead; see {@link ImageFieldScope}. */
  scope?: ImageFieldScope
}

export interface ChoiceFieldDescriptor<OptionValue extends string = string> {
  kind: 'choice'
  label: string
  options: readonly { value: OptionValue; label: string }[]
  defaultValue: OptionValue
}

export interface BooleanFieldDescriptor {
  kind: 'boolean'
  label: string
  defaultValue?: boolean
}

export type FieldDescriptor =
  | TextFieldDescriptor
  | ColorFieldDescriptor
  | NumberFieldDescriptor
  | ImageFieldDescriptor
  | ChoiceFieldDescriptor
  | BooleanFieldDescriptor

export interface TemplateAssetManifest {
  /** Public URL of each `assets/<key>.<ext>` file, by field key. */
  common: Record<string, string>
  /** Public URL of each `assets/<key>.<variant>.<ext>` file, by variant and field key. */
  variants: Record<string, Record<string, string>>
  /** Public URL of every template asset file, by template-relative path such as `assets/hero.en.webp`. */
  files?: Record<string, string>
}

export interface StudioUser {
  id: string
  username: string
  role: 'admin' | 'user'
}

export interface ResolvedRenderPayload {
  template: string
  variant: string
  data: Record<string, string | number | boolean>
  assets: TemplateAssetManifest
  width: number
  height: number
}

export type TemplateFields = Record<string, FieldDescriptor>

type InferFieldValue<Field> =
  Field extends { kind: 'number' }
    ? number
    : Field extends { kind: 'boolean' }
    ? boolean
    : Field extends {
        kind: 'choice'
        options: readonly { value: infer OptionValue extends string }[]
      }
      ? OptionValue
      : string

type InferFieldsData<Fields> = {
  -readonly [K in keyof Fields]: InferFieldValue<Fields[K]>
}

export interface TemplateMeta {
  title: string
  description?: string
  marketingDescription?: string
  tags?: string[]
}

export interface TemplateVariants {
  default: string
  labels?: Record<string, string>
}

export type TemplateContentEntry<Fields extends TemplateFields> = Partial<{
  [Key in keyof Fields]: InferFieldValue<Fields[Key]>
}>

export type TemplateContent<Fields extends TemplateFields> = Record<
  string,
  TemplateContentEntry<Fields>
>

export type NoUnknownMetaKeys<Meta extends TemplateMeta> =
  Exclude<keyof Meta, keyof TemplateMeta> extends never
    ? unknown
    : { [Key in Exclude<keyof Meta, keyof TemplateMeta>]: never }

type VariantContentKeys<Content> = Extract<keyof Content, string>

type NoUnknownVariantKeys<Variants extends TemplateVariants> =
  Exclude<keyof Variants, keyof TemplateVariants> extends never
    ? unknown
    : { [Key in Exclude<keyof Variants, keyof TemplateVariants>]: never }

type NoUnknownVariantDefault<Variants extends TemplateVariants, Content> =
  string extends Variants['default']
    ? unknown
    : Variants['default'] extends VariantContentKeys<Content>
      ? unknown
      : { default: never }

type NoUnknownVariantLabels<Variants extends TemplateVariants, Content> =
  Variants extends { labels: infer Labels }
    ? Labels extends object
      ? string extends keyof Labels
        ? unknown
        : Exclude<keyof Labels, VariantContentKeys<Content>> extends never
          ? unknown
          : {
              labels: Labels & {
                [Key in Exclude<keyof Labels, VariantContentKeys<Content>>]: never
              }
            }
      : unknown
    : unknown

export type NoUnknownContentKeys<
  Content extends TemplateContent<Fields>,
  Fields extends TemplateFields,
> = {
  [Variant in keyof Content]: Content[Variant] & Record<
    Exclude<keyof Content[Variant], keyof Fields>,
    never
  >
}

export interface TemplateBase<
  Fields extends TemplateFields = TemplateFields,
  Content extends TemplateContent<Fields> = TemplateContent<Fields>,
  Width extends number = number,
  Height extends number = number,
  Meta extends TemplateMeta = TemplateMeta,
  Variants extends TemplateVariants = TemplateVariants,
> {
  meta: Meta
  width: Width
  height: Height
  fields: Fields
  variants: Variants
  content: Content
}

export interface TemplateDefinition<
  Fields extends TemplateFields = TemplateFields,
  Content extends TemplateContent<Fields> = TemplateContent<Fields>,
  Width extends number = number,
  Height extends number = number,
  Meta extends TemplateMeta = TemplateMeta,
  Variants extends TemplateVariants = TemplateVariants,
> extends TemplateBase<Fields, Content, Width, Height, Meta, Variants> {
  /** How image captures are rendered; omitted means `'dynamic'`. */
  renderMode?: TemplateRenderMode
  render(props: TemplateRenderProps<TemplateBase<Fields, Content, Width, Height, Meta, Variants>>): ReactNode
}

/**
 * `'dynamic'` mounts the template in the browser before capturing it, so client effects run.
 * `'static'` renders the template once on the server and the browser only applies CSS, loads
 * fonts and images, and captures; `render` must be a pure function of its props.
 */
export type TemplateRenderMode = 'static' | 'dynamic'

export interface TemplateRegistryEntry {
  slug: string
  segments: string[]
  meta: TemplateMeta
  width: number
  height: number
  variants: TemplateVariants
  variantKeys: string[]
  assets: TemplateAssetManifest
  load: () => Promise<{ default: TemplateDefinition }>
}

export interface TemplateRenderProps<
  Definition extends TemplateBase = TemplateDefinition,
> {
  data: InferTemplateData<Definition>
  /** @deprecated Read images from `data`: each image field already holds the URL resolved for the selected variant. */
  assets: TemplateAssetManifest
  variant: keyof Definition['content'] & string
  width: Definition['width']
  height: Definition['height']
}

export type InferTemplateData<Def extends TemplateBase> = InferFieldsData<Def['fields']>

export type TemplateInput<
  Fields extends TemplateFields,
  Content extends TemplateContent<Fields>,
  Width extends number,
  Height extends number,
  Meta extends TemplateMeta,
  Variants extends TemplateVariants,
> = {
  meta: Meta & NoUnknownMetaKeys<Meta>
  width: Width
  height: Height
  fields: Fields
  variants: Variants &
    NoUnknownVariantKeys<Variants> &
    NoUnknownVariantDefault<Variants, Content> &
    NoUnknownVariantLabels<Variants, Content>
  content: Content & NoUnknownContentKeys<Content, Fields>
}
