import { mkdir, readdir, rmdir, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { assertRasterSignature, decodeStrictBase64, type RasterMimeType } from '@/shared/raster-image'
import { imageExtensions, legacyCommonDirectory } from '@/tooling/discovery/find-assets'
import { findTemplates } from '@/tooling/discovery/find-templates'
import { AssetUploadError } from './errors'

const maxAssetBytes = 8_000_000
const identifierPattern = /^[A-Za-z0-9][A-Za-z0-9_-]*$/
const mimeExtensions: Record<string, string> = {
  'image/gif': '.gif',
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp'
}

/** `variant` writes `assets/<key>.<variant>.<ext>`; `default` writes `assets/<key>.<ext>` for every variant. */
export type AssetUploadTarget = 'variant' | 'default'

export interface ReplaceAssetInput {
  templateSlug: string
  target: AssetUploadTarget
  variant: string
  fieldKey: string
  mimeType: string
  data: string
}

function decodeAsset (data: string): Buffer {
  try {
    return decodeStrictBase64(data, maxAssetBytes)
  } catch (error) {
    if (error instanceof RangeError) throw new AssetUploadError(413, 'El asset supera el límite de 8 MB')
    throw new AssetUploadError(400, 'Los datos del asset no son base64 válido')
  }
}

function validateImageSignature (mimeType: string, bytes: Buffer): void {
  try {
    assertRasterSignature(mimeType as RasterMimeType, bytes)
  } catch {
    throw new AssetUploadError(415, 'El contenido no coincide con el tipo de imagen declarado')
  }
}

async function removeImages (directory: string, stem: string): Promise<void> {
  let entries
  try {
    entries = await readdir(directory, { withFileTypes: true })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return
    throw error
  }

  for (const entry of entries) {
    const extension = path.extname(entry.name).toLowerCase()
    if (!entry.isFile() || !imageExtensions.has(extension)) continue
    if (entry.name.slice(0, -extension.length) === stem) await unlink(path.join(directory, entry.name))
  }
}

async function removeIfEmpty (directory: string): Promise<void> {
  try {
    await rmdir(directory)
  } catch {
    // Not empty or already gone.
  }
}

/** Writes the uploaded image to the template's assets and returns its template-relative path. */
export async function replaceAsset (projectRoot: string, input: ReplaceAssetInput): Promise<string> {
  if (!identifierPattern.test(input.fieldKey)) {
    throw new AssetUploadError(400, 'La key del field no es válida')
  }
  if (input.target !== 'variant' && input.target !== 'default') {
    throw new AssetUploadError(400, 'El destino del asset no es válido')
  }
  if (input.target === 'variant' && !identifierPattern.test(input.variant)) {
    throw new AssetUploadError(400, 'La variante no es válida')
  }

  const extension = mimeExtensions[input.mimeType]
  if (!extension) throw new AssetUploadError(415, 'Tipo de imagen no soportado')
  const bytes = decodeAsset(input.data)
  validateImageSignature(input.mimeType, bytes)

  const templatesDirectory = path.join(projectRoot, 'src', 'templates')
  const templates = await findTemplates(templatesDirectory)
  const template = templates.find((candidate) => candidate.slug === input.templateSlug)
  if (!template) throw new AssetUploadError(404, 'La plantilla no existe')

  const assetsDirectory = path.join(template.absolutePath, 'assets')
  const stem = input.target === 'variant' ? `${input.fieldKey}.${input.variant}` : input.fieldKey
  const legacyDirectory = path.join(assetsDirectory, input.target === 'variant' ? input.variant : legacyCommonDirectory)

  // Replace every file that fills the same slot, including the deprecated layout.
  await mkdir(assetsDirectory, { recursive: true })
  await removeImages(assetsDirectory, stem)
  await removeImages(legacyDirectory, input.fieldKey)
  await removeIfEmpty(legacyDirectory)

  const fileName = `${stem}${extension}`
  await writeFile(path.join(assetsDirectory, fileName), bytes)
  return `assets/${fileName}`
}
