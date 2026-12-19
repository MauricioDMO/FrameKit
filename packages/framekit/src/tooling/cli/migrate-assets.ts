import { access, rename, rmdir } from 'node:fs/promises'
import path from 'node:path'

import { findTemplateAssets } from '@/tooling/discovery/find-assets'
import { findTemplates } from '@/tooling/discovery/find-templates'
import { migratedAssetPath } from './asset-diagnostics'

export interface AssetMove {
  from: string
  to: string
}

async function exists (filePath: string): Promise<boolean> {
  try {
    await access(filePath)
    return true
  } catch {
    return false
  }
}

/**
 * Moves `assets/common/<key>.<ext>` to `assets/<key>.<ext>` and `assets/<variant>/<key>.<ext>` to
 * `assets/<key>.<variant>.<ext>`. Nothing moves when any destination is already taken.
 */
export async function migrateAssets (projectRoot: string): Promise<AssetMove[]> {
  const templates = await findTemplates(path.join(projectRoot, 'src', 'templates'))
  const moves: AssetMove[] = []
  const directories = new Set<string>()
  const conflicts: string[] = []
  const destinations = new Set<string>()

  for (const template of templates) {
    const assetsDirectory = path.join(template.absolutePath, 'assets')
    for (const file of (await findTemplateAssets(template.absolutePath, template.slug)).files) {
      if (!file.legacy) continue
      const to = path.join(assetsDirectory, migratedAssetPath(file))
      if (destinations.has(to) || await exists(to)) conflicts.push(`${file.sourcePath} → ${to}`)
      destinations.add(to)
      moves.push({ from: file.sourcePath, to })
      directories.add(path.dirname(file.sourcePath))
    }
  }

  if (conflicts.length > 0) {
    throw new Error(`No se movió ningún asset; estos destinos ya existen:\n${conflicts.join('\n')}`)
  }

  for (const move of moves) await rename(move.from, move.to)
  for (const directory of directories) {
    try {
      await rmdir(directory)
    } catch {
      // Keeps directories that still hold non-image files.
    }
  }
  return moves
}
