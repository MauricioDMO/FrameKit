// @vitest-environment node

import { mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { describe, expect, it, vi } from 'vitest'

import { handleAssetUpload } from '@/tooling/dev/asset-upload/index'

import {
  createProject,
  expectJsonResponse,
  newAssetBytes,
  oldAssetBytes,
  requestFor,
  responseFor,
  uploadBody,
  variant
} from './support'

function deferred (): { promise: Promise<void>; resolve: () => void } {
  let resolve!: () => void
  const promise = new Promise<void>((_resolve) => {
    resolve = _resolve
  })
  return { promise, resolve }
}

describe('handleAssetUpload success', () => {
  it.each(['hero', 'language'])('replaces a legacy %s variant asset with a flat variant file and regenerates the manifest', async (fieldKey) => {
    const project = await createProject(fieldKey)
    const regenerationStarted = deferred()
    const releaseRegeneration = deferred()
    const regenerate = vi.fn(async () => {
      regenerationStarted.resolve()
      await releaseRegeneration.promise
    })
    const response = responseFor()
    const upload = handleAssetUpload(requestFor(uploadBody({ fieldKey })), response, { projectRoot: project.root, regenerate })

    try {
      await expect(readFile(project.oldAsset)).resolves.toEqual(oldAssetBytes)
      await regenerationStarted.promise
      expect(response.body).toBeUndefined()
      expect(response.headers).toEqual({})
      await expect(readFile(project.oldAsset)).rejects.toMatchObject({ code: 'ENOENT' })
      await expect(readFile(project.newAsset)).resolves.toEqual(newAssetBytes)
      await expect(stat(project.legacyDirectory)).rejects.toMatchObject({ code: 'ENOENT' })

      releaseRegeneration.resolve()
      await expect(upload).resolves.toBe(true)
      expect(regenerate).toHaveBeenCalledOnce()
      expectJsonResponse(response, 200, { status: 'ok', path: `assets/${fieldKey}.${variant}.png` })
    } finally {
      releaseRegeneration.resolve()
      await upload.catch(() => undefined)
      await rm(project.root, { recursive: true, force: true })
    }
  })

  it('writes a default asset and replaces only the default slot in both layouts', async () => {
    const project = await createProject()
    const legacyCommon = path.join(project.assetsDirectory, 'common')
    await mkdir(legacyCommon)
    await writeFile(path.join(legacyCommon, 'hero.webp'), oldAssetBytes)
    await writeFile(path.join(legacyCommon, 'logo.svg'), oldAssetBytes)
    await writeFile(path.join(project.assetsDirectory, 'hero.gif'), oldAssetBytes)
    const response = responseFor()

    try {
      await expect(handleAssetUpload(requestFor(uploadBody({ target: 'default' })), response, { projectRoot: project.root, regenerate: async () => undefined })).resolves.toBe(true)

      expectJsonResponse(response, 200, { status: 'ok', path: 'assets/hero.png' })
      await expect(readFile(path.join(project.assetsDirectory, 'hero.png'))).resolves.toEqual(newAssetBytes)
      expect((await readdir(project.assetsDirectory)).sort()).toEqual(['common', 'es', 'hero.png'])
      expect(await readdir(legacyCommon)).toEqual(['logo.svg'])
      await expect(readFile(project.oldAsset)).resolves.toEqual(oldAssetBytes)
    } finally {
      await rm(project.root, { recursive: true, force: true })
    }
  })
})
