// @vitest-environment node

import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { migrateAssets } from '@/tooling/cli/migrate-assets'

const roots: string[] = []

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })))
})

async function createTemplate (files: string[]): Promise<{ root: string; assets: string }> {
  const root = await mkdtemp(path.join(os.tmpdir(), 'framekit-migrate-'))
  roots.push(root)
  const template = path.join(root, 'src', 'templates', 'social', 'post')
  await mkdir(template, { recursive: true })
  await writeFile(path.join(template, 'template.tsx'), 'export default {}')
  for (const file of files) {
    await mkdir(path.dirname(path.join(template, 'assets', file)), { recursive: true })
    await writeFile(path.join(template, 'assets', file), file)
  }
  return { root, assets: path.join(template, 'assets') }
}

describe('migrateAssets', () => {
  it('moves legacy files to the flat layout and removes the emptied directories', async () => {
    const { root, assets } = await createTemplate(['common/hero.png', 'en/hero.webp', 'logo.svg'])

    const moves = await migrateAssets(root)

    expect(moves).toEqual([
      { from: path.join(assets, 'common', 'hero.png'), to: path.join(assets, 'hero.png') },
      { from: path.join(assets, 'en', 'hero.webp'), to: path.join(assets, 'hero.en.webp') }
    ])
    expect((await readdir(assets)).sort()).toEqual(['hero.en.webp', 'hero.png', 'logo.svg'])
  })

  it('moves nothing when two legacy files would share a destination', async () => {
    const { root, assets } = await createTemplate(['common/hero.en.png', 'common/logo.png', 'en/hero.png'])

    await expect(migrateAssets(root)).rejects.toThrow(`No se movió ningún asset; estos destinos ya existen:\n${path.join(assets, 'en', 'hero.png')} → ${path.join(assets, 'hero.en.png')}`)
    expect((await readdir(assets)).sort()).toEqual(['common', 'en'])
    expect((await readdir(path.join(assets, 'common'))).sort()).toEqual(['hero.en.png', 'logo.png'])
  })
})
