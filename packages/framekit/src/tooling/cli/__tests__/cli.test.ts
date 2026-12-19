// @vitest-environment node

import { spawn } from 'node:child_process'
import { mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { afterEach, describe, expect, it } from 'vitest'

import { runChild } from '@/tooling/cli/run-child'

const cliFile = fileURLToPath(new URL('../index.ts', import.meta.url))
const tsxCli = fileURLToPath(import.meta.resolve('tsx/cli'))
const packageTsconfig = fileURLToPath(new URL('../../../../tsconfig.json', import.meta.url))
const temporaryRoots: string[] = []
const validTemplateSource = `export default {
  meta: { title: 'Valid template' },
  width: 1080,
  height: 1080,
  fields: {},
  content: { en: {} },
  variants: { default: 'en' },
  render: () => null,
}`
const invalidDataTemplateSource = `export default {
  meta: { title: 'Invalid data template' },
  width: 1080,
  height: 1080,
  fields: { title: { kind: 'text', label: 'Title' } },
  content: { en: { title: '' } },
  variants: { default: 'en' },
  render: () => null,
}`

async function createProject (): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), 'framekit-cli-'))
  temporaryRoots.push(root)
  await writeFile(path.join(root, 'package.json'), '{"type":"module"}')
  return root
}

async function runCli (root: string, args: readonly string[], env: Record<string, string> = {}): Promise<{
  code: number | null
  stdout: string
  stderr: string
}> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [tsxCli, cliFile, ...args], {
      cwd: root,
      env: { ...process.env, npm_config_user_agent: '', TSX_TSCONFIG_PATH: packageTsconfig, ...env },
      stdio: ['ignore', 'pipe', 'pipe']
    })
    let stdout = ''
    let stderr = ''
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => { stdout += chunk })
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => { stderr += chunk })
    child.once('error', reject)
    child.once('close', (code) => resolve({ code, stdout, stderr }))
  })
}

async function addTemplate (root: string, source: string, name = 'example'): Promise<void> {
  const directory = path.join(root, 'src', 'templates', name)
  await mkdir(directory, { recursive: true })
  await writeFile(path.join(directory, 'template.tsx'), source)
}

async function addFrameKitRuntime (root: string): Promise<void> {
  const directory = path.join(root, 'node_modules', '@mauriciodmo', 'framekit')
  await mkdir(directory, { recursive: true })
  await writeFile(path.join(directory, 'package.json'), JSON.stringify({
    name: '@mauriciodmo/framekit',
    type: 'module',
    exports: './index.js'
  }))
  const validationModule = new URL('../../../core/validation/index.ts', import.meta.url).href
  const resolveTemplateDataModule = new URL('../../../core/template-data/resolve-template-data.ts', import.meta.url).href
  await writeFile(path.join(directory, 'index.js'), [
    `export { validateTemplateDefinition, validateTemplateData } from ${JSON.stringify(validationModule)}`,
    `export { resolveTemplateData } from ${JSON.stringify(resolveTemplateDataModule)}`
  ].join('\n'))
}

// Adds the editor entry and React packages that `check` loads to render static templates.
async function addStaticRenderRuntime (root: string): Promise<void> {
  await addFrameKitRuntime(root)
  const directory = path.join(root, 'node_modules', '@mauriciodmo', 'framekit')
  await writeFile(path.join(directory, 'package.json'), JSON.stringify({
    name: '@mauriciodmo/framekit',
    type: 'module',
    exports: { '.': './index.js', './editor': './editor.js' }
  }))
  const canvasModule = new URL('../../../shared/template-canvas.tsx', import.meta.url).href
  await writeFile(path.join(directory, 'editor.js'), `export { TemplateCanvas } from ${JSON.stringify(canvasModule)}`)
  for (const name of ['react', 'react-dom']) {
    const packageDirectory = path.dirname(fileURLToPath(import.meta.resolve(`${name}/package.json`)))
    await symlink(packageDirectory, path.join(root, 'node_modules', name), 'dir')
  }
}

function staticTemplateSource (title: string, renderMode: 'static' | 'dynamic', render: string): string {
  return `export default {
  meta: { title: ${JSON.stringify(title)} },
  width: 1080,
  height: 1080,
  fields: {},
  content: { en: {}, es: {} },
  variants: { default: 'en' },
  renderMode: ${JSON.stringify(renderMode)},
  render: ${render},
}`
}

async function addInvalidDataTemplate (root: string): Promise<void> {
  await addFrameKitRuntime(root)
  await addTemplate(root, invalidDataTemplateSource)
}

afterEach(async () => {
  await Promise.all(temporaryRoots.splice(0).map((root) => rm(root, { recursive: true, force: true })))
})

describe('framekit CLI', () => {
  it.each([
    ['unknown command', ['unknown']],
    ['missing command', []],
    ['extra arguments', ['generate', 'extra']],
    ['browser without install', ['browser']],
    ['unsupported browser install argument', ['browser', 'install', '--dry-run']]
  ] as const)('prints usage for %s', async (_caseName, args) => {
    const result = await runCli(await createProject(), args)

    expect(result.code).toBe(1)
    expect(result.stderr).toContain('Uso: framekit <generate|check|dev|build|start|migrate-assets>')
  })

  it('rejects an empty template catalog without writing generated output', async () => {
    const root = await createProject()
    await mkdir(path.join(root, 'src', 'templates'), { recursive: true })

    const result = await runCli(root, ['generate'])

    expect(result.code).toBe(1)
    expect(result.stderr).toContain(path.join(root, 'src', 'templates'))
    await expect(readFile(path.join(root, 'src', 'generated', 'framekit', 'templates.ts'))).rejects.toThrow()
  })

  it('reports the invalid template path and removes its temporary checker', { timeout: 15_000 }, async () => {
    const root = await createProject()
    await addInvalidDataTemplate(root)

    const result = await runCli(root, ['check'])

    expect(result.code).toBe(1)
    expect(result.stderr).toContain(path.join(root, 'src', 'templates', 'example', 'template.tsx'))
    expect(result.stderr).toContain('content.en.title: required')
    expect((await readdir(path.join(root, '.framekit'))).filter((entry) => /^(check|summary)-/.test(entry))).toEqual([])
  })

  it('does not run Next build when template checking fails', { timeout: 15_000 }, async () => {
    const root = await createProject()
    await addInvalidDataTemplate(root)

    const result = await runCli(root, ['build'])

    expect(result.code).toBe(1)
    expect(result.stderr).toContain('content.en.title: required')
    await expect(readdir(path.join(root, '.framekit', 'next'))).rejects.toThrow()
  })

  it('generates a valid template in the source output directory', async () => {
    const root = await createProject()
    await addFrameKitRuntime(root)
    await addTemplate(root, validTemplateSource)

    const result = await runCli(root, ['generate'])

    expect(result.code).toBe(0)
    expect(result.stdout).toContain('FrameKit: 1 template')
    const generated = await readFile(path.join(root, 'src', 'generated', 'framekit', 'templates.ts'), 'utf8')
    expect(generated).toContain('export const templates')
    expect(generated).toContain('slug: "example"')
  })

  it('checks a valid template and removes temporary files', { timeout: 15_000 }, async () => {
    const root = await createProject()
    await addFrameKitRuntime(root)
    await addTemplate(root, validTemplateSource)

    const result = await runCli(root, ['check'])

    expect(result.code).toBe(0)
    expect((await readdir(path.join(root, '.framekit'))).filter((entry) => /^(check|summary)-/.test(entry))).toEqual([])
  })

  it('fails check on asset reference errors and only warns about asset layout issues', { timeout: 15_000 }, async () => {
    const root = await createProject()
    await addFrameKitRuntime(root)
    const warnOnly = validTemplateSource.replace('fields: {}', "fields: { logo: { kind: 'image', label: 'Logo', required: false } }")
    await addTemplate(root, warnOnly, 'legacy')
    await mkdir(path.join(root, 'src', 'templates', 'legacy', 'assets', 'common'), { recursive: true })
    await writeFile(path.join(root, 'src', 'templates', 'legacy', 'assets', 'common', 'logo.png'), 'png')

    const warned = await runCli(root, ['check'])

    expect(warned.code).toBe(0)
    expect(warned.stderr).toContain('advertencia: assets/common/logo.png usa la estructura obsoleta')

    await addTemplate(root, warnOnly.replace('content: { en: {} }', "content: { en: { logo: './assets/missing.png' } }"), 'broken')
    const failed = await runCli(root, ['check'])

    expect(failed.code).toBe(1)
    expect(failed.stderr).toContain(`${path.join(root, 'src', 'templates', 'broken', 'template.tsx')}: content.en.logo: './assets/missing.png' no existe`)
  })

  it('renders every variant of static templates only and reports their render errors', { timeout: 15_000 }, async () => {
    const root = await createProject()
    await addStaticRenderRuntime(root)
    await addTemplate(root, staticTemplateSource('Pure', 'static', '() => "Static artwork"'), 'pure')
    await addTemplate(root, staticTemplateSource('Throws', 'static', '({ variant }) => { if (variant === "es") throw new Error("static boom"); return null }'), 'throws')
    await addTemplate(root, staticTemplateSource('Dynamic', 'dynamic', '() => { throw new Error("dynamic boom") }'), 'dynamic')

    const result = await runCli(root, ['check'])

    expect(result.code).toBe(1)
    expect(result.stderr).toContain(`${path.join(root, 'src', 'templates', 'throws', 'template.tsx')}: content.es: static render failed: static boom`)
    expect(result.stderr).not.toContain(path.join(root, 'src', 'templates', 'pure'))
    expect(result.stderr).not.toContain('dynamic boom')
  })

  it('finds a nested standalone server and returns its exit code', async () => {
    const root = await createProject()
    const serverDirectory = path.join(root, '.framekit', 'next', 'standalone', 'apps', 'example')
    await mkdir(path.join(serverDirectory, '.framekit', 'next'), { recursive: true })
    await writeFile(path.join(serverDirectory, '.framekit', 'next', 'BUILD_ID'), 'test')
    await writeFile(path.join(serverDirectory, 'server.js'), "process.stdout.write('server-ready ' + process.env.MALLOC_MMAP_THRESHOLD_ + ' ' + process.env.MALLOC_ARENA_MAX); process.exitCode = 7")

    const result = await runCli(root, ['start'], { MALLOC_ARENA_MAX: '4' })

    expect(result.code).toBe(7)
    expect(result.stdout).toContain('server-ready 131072 4')
  })

  it('inherits PLAYWRIGHT_BROWSERS_PATH and returns the child exit code', async () => {
    const root = await createProject()
    const browsersPath = path.join(root, 'browsers')
    const childFile = path.join(root, 'child.cjs')
    await writeFile(childFile, `process.exitCode = process.env.PLAYWRIGHT_BROWSERS_PATH === ${JSON.stringify(browsersPath)} ? 17 : 18`)

    const previousBrowsersPath = process.env.PLAYWRIGHT_BROWSERS_PATH
    process.env.PLAYWRIGHT_BROWSERS_PATH = browsersPath
    try {
      await expect(runChild(childFile, [], root)).resolves.toBe(17)
    } finally {
      if (previousBrowsersPath === undefined) delete process.env.PLAYWRIGHT_BROWSERS_PATH
      else process.env.PLAYWRIGHT_BROWSERS_PATH = previousBrowsersPath
    }
  })
})
