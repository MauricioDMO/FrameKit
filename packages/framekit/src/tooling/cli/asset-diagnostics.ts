import type { DiscoveredAsset } from '@/tooling/discovery/find-assets'
import { legacyCommonDirectory } from '@/tooling/discovery/find-assets'

/** The parts of a loaded template definition that asset diagnostics need, serializable across processes. */
export interface TemplateAssetUsage {
  fields: Record<string, { kind: string; scope?: string; defaultValue?: unknown }>
  variants: string[]
  /** Image field values from `content`, by variant. */
  content: Record<string, Record<string, unknown>>
}

export interface AssetDiagnostic {
  level: 'error' | 'warning'
  message: string
}

const templateAssetPrefix = './assets/'

/** New-layout path for a file in the deprecated `assets/common/` or `assets/<variant>/` layout. */
export function migratedAssetPath (asset: Pick<DiscoveredAsset, 'relativePath'>): string {
  const [directory, name] = asset.relativePath.split('/')
  const dot = name.lastIndexOf('.')
  const stem = dot === -1 ? name : name.slice(0, dot)
  const extension = dot === -1 ? '' : name.slice(dot)
  return directory === legacyCommonDirectory ? name : `${stem}.${directory}${extension}`
}

function editDistance (left: string, right: string): number {
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index)
  for (let i = 1; i <= left.length; i++) {
    const current = [i]
    for (let j = 1; j <= right.length; j++) {
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (left[i - 1] === right[j - 1] ? 0 : 1))
    }
    previous = current
  }
  return previous[right.length]
}

function closestKey (key: string, candidates: string[]): string | undefined {
  const lower = key.toLowerCase()
  return candidates.find((candidate) => candidate.toLowerCase() === lower || lower.startsWith(candidate.toLowerCase())) ??
    candidates.find((candidate) => editDistance(lower, candidate.toLowerCase()) <= 2)
}

export function diagnoseTemplateAssets (usage: TemplateAssetUsage, files: readonly DiscoveredAsset[]): AssetDiagnostic[] {
  const diagnostics: AssetDiagnostic[] = []
  const error = (message: string) => diagnostics.push({ level: 'error', message })
  const warn = (message: string) => diagnostics.push({ level: 'warning', message })
  const existing = new Set(files.map((file) => `assets/${file.relativePath}`))
  const referenced = new Set<string>()
  const imageKeys = Object.entries(usage.fields).filter(([, field]) => field.kind === 'image').map(([key]) => key)

  function checkReference (label: string, value: unknown): void {
    if (typeof value !== 'string' || !value.startsWith('.')) return
    if (!value.startsWith(templateAssetPrefix)) {
      error(`${label}: '${value}' debe apuntar a un archivo dentro de ./assets/`)
      return
    }
    const path = value.slice(2)
    if (!existing.has(path)) {
      error(`${label}: '${value}' no existe`)
      return
    }
    referenced.add(path)
  }

  for (const key of imageKeys) {
    const field = usage.fields[key]
    checkReference(`fields.${key}.defaultValue`, field.defaultValue)
    for (const variant of usage.variants) checkReference(`content.${variant}.${key}`, usage.content[variant]?.[key])
    if (field.scope !== undefined) {
      warn(`fields.${key}.scope está obsoleto; nombra el archivo assets/${key}.<ext> para todas las variantes o assets/${key}.<variante>.<ext> para una`)
    }
  }

  const pointsTo = (value: unknown, path: string) => value === `./${path}`

  for (const file of files) {
    const path = `assets/${file.relativePath}`
    if (file.legacy) {
      warn(`${path} usa la estructura obsoleta; renómbralo a assets/${migratedAssetPath(file)} o ejecuta framekit migrate-assets`)
    }
    if (file.key === undefined) {
      if (!referenced.has(path)) {
        warn(`${path} no sigue la convención <campo>.<ext> o <campo>.<variante>.<ext> y ningún valor lo referencia`)
      }
      continue
    }

    const field = usage.fields[file.key]
    if (field === undefined || field.kind !== 'image') {
      if (referenced.has(path)) continue
      if (field !== undefined) {
        warn(`${path}: '${file.key}' no es un campo de imagen; el archivo no se usa`)
        continue
      }
      const suggestion = closestKey(file.key, imageKeys)
      warn(`${path}: no hay ningún campo de imagen '${file.key}'${suggestion === undefined ? '' : `. ¿Quisiste decir '${suggestion}'?`}`)
      continue
    }

    if (file.variant === undefined) {
      if (typeof field.defaultValue === 'string' && field.defaultValue !== '' && !pointsTo(field.defaultValue, path)) {
        warn(`fields.${file.key}.defaultValue y ${path} definen la misma imagen; se usa fields.${file.key}.defaultValue`)
      }
      continue
    }

    if (!usage.variants.includes(file.variant)) {
      warn(`${path}: la variante '${file.variant}' no existe. Variantes: ${usage.variants.join(', ')}`)
      continue
    }
    if (field.scope === 'common') {
      warn(`${path}: '${file.key}' tiene scope 'common'; este archivo nunca se usa`)
      continue
    }
    const content = usage.content[file.variant]?.[file.key]
    if (typeof content === 'string' && !pointsTo(content, path)) {
      warn(`content.${file.variant}.${file.key} y ${path} definen la misma imagen; se usa content.${file.variant}.${file.key}`)
    }
  }

  return diagnostics
}
