import { createRequire } from 'node:module'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { findTemplateAssets, type DiscoveredTemplateAssets } from '@/tooling/discovery/find-assets'
import { diagnoseTemplateAssets, type TemplateAssetUsage } from './asset-diagnostics'
import type { DiscoveredTemplate } from '@/tooling/discovery/types'
import type { TemplateAssetManifest } from '@/types'
import { generate } from './generate'
import { runChild } from './run-child'

const require = createRequire(import.meta.url)

function createCheckSource (
  templates: readonly DiscoveredTemplate[],
  checkFile: string,
  assetsBySlug: Readonly<Record<string, TemplateAssetManifest>>,
  usageFile: string
): string {
  const imports = templates.map((template, index) => {
    const templateFile = path.join(template.absolutePath, 'template.tsx')
    let specifier = path.relative(path.dirname(checkFile), templateFile).replaceAll(path.sep, '/')
    if (!specifier.startsWith('.')) specifier = `./${specifier}`
    return `const template${index} = (await import(${JSON.stringify(specifier)})).default`
  })
  const entries = templates.map((template, index) =>
    `  [${JSON.stringify(path.join(template.absolutePath, 'template.tsx'))}, template${index}, ${JSON.stringify(assetsBySlug[template.slug])}],`
  )

  return `${imports.join('\n')}
import { writeFile } from 'node:fs/promises'
import { resolveTemplateData, validateTemplateData, validateTemplateDefinition } from '@mauriciodmo/framekit'

const templates = [
${entries.join('\n')}
] as const

let failed = false
// Image field usage per template, read by the parent process for asset diagnostics.
const usage = {}

// Static templates render on the server for every capture, so render each variant here too:
// errors thrown while rendering surface before deployment. The browser is not involved.
async function renderStatic (definition, variant, data, assets) {
  const [{ createElement }, { prerenderToNodeStream }, { TemplateCanvas }] = await Promise.all([
    import('react'),
    import('react-dom/static'),
    import('@mauriciodmo/framekit/editor')
  ])
  const errors = []
  const { prelude } = await prerenderToNodeStream(
    createElement(TemplateCanvas, { definition, data, assets, variant }),
    { onError: (error) => { errors.push(error) } }
  )
  for await (const _chunk of prelude) { /* drain */ }
  if (errors.length > 0) throw errors[0]
}

for (const [templatePath, definition, assets] of templates) {
  const definitionResult = validateTemplateDefinition(definition)

  if (!definitionResult.success) {
    console.error(\`\${templatePath}: \${definitionResult.error}\`)
    failed = true
    continue
  }

  const { fields, content } = definitionResult.definition
  const imageKeys = Object.keys(fields).filter((key) => fields[key].kind === 'image')
  usage[templatePath] = {
    fields: Object.fromEntries(Object.entries(fields).map(([key, field]) => [key, field.kind === 'image' ? { kind: field.kind, scope: field.scope, defaultValue: field.defaultValue } : { kind: field.kind }])),
    variants: Object.keys(content),
    content: Object.fromEntries(Object.entries(content).map(([variant, values]) => [variant, Object.fromEntries(imageKeys.filter((key) => key in values).map((key) => [key, values[key]]))]))
  }

  for (const variant of Object.keys(definitionResult.definition.content)) {
    const data = resolveTemplateData(definitionResult.definition, variant, {}, assets)
    const errors = validateTemplateData(definitionResult.definition, data)

    for (const [field, error] of Object.entries(errors)) {
      const limit = 'min' in error ? \` (min: \${error.min})\` : 'max' in error ? \` (max: \${error.max})\` : 'minLength' in error ? \` (minLength: \${error.minLength})\` : 'maxLength' in error ? \` (maxLength: \${error.maxLength})\` : ''
      console.error(\`\${templatePath}: content.\${variant}.\${field}: \${error.code}\${limit}\`)
      failed = true
    }

    if (definitionResult.definition.renderMode === 'static' && Object.keys(errors).length === 0) {
      try {
        await renderStatic(definitionResult.definition, variant, data, assets)
      } catch (error) {
        console.error(\`\${templatePath}: content.\${variant}: static render failed: \${error instanceof Error ? error.message : String(error)}\`)
        failed = true
      }
    }
  }
}

await writeFile(${JSON.stringify(usageFile)}, JSON.stringify(usage), 'utf8')
if (failed) process.exitCode = 1
`
}

async function readUsage (usageFile: string): Promise<Record<string, TemplateAssetUsage>> {
  try {
    return JSON.parse(await readFile(usageFile, 'utf8')) as Record<string, TemplateAssetUsage>
  } catch {
    // The check script failed before writing usage; its own errors are already reported.
    return {}
  }
}

function reportAssetDiagnostics (
  templates: readonly DiscoveredTemplate[],
  discovered: Readonly<Record<string, DiscoveredTemplateAssets>>,
  usageByPath: Readonly<Record<string, TemplateAssetUsage>>
): boolean {
  let failed = false
  for (const template of templates) {
    const templatePath = path.join(template.absolutePath, 'template.tsx')
    const usage = usageByPath[templatePath]
    if (usage === undefined) continue

    for (const diagnostic of diagnoseTemplateAssets(usage, discovered[template.slug].files)) {
      if (diagnostic.level === 'error') {
        console.error(`${templatePath}: ${diagnostic.message}`)
        failed = true
      } else {
        console.warn(`${templatePath}: advertencia: ${diagnostic.message}`)
      }
    }
  }
  return failed
}

export async function check (projectRoot: string): Promise<number> {
  const templates = await generate(projectRoot)
  const discovered = Object.fromEntries(
    await Promise.all(templates.map(async (template) => [
      template.slug,
      await findTemplateAssets(template.absolutePath, template.slug)
    ] as const))
  )
  const assetsBySlug = Object.fromEntries(Object.entries(discovered).map(([slug, assets]) => [slug, assets.manifest]))
  const framekitDirectory = path.join(projectRoot, '.framekit')
  await mkdir(framekitDirectory, { recursive: true })
  const temporaryDirectory = await mkdtemp(path.join(framekitDirectory, 'check-'))
  const checkFile = path.join(temporaryDirectory, 'templates.mts')
  const usageFile = path.join(temporaryDirectory, 'usage.json')

  try {
    await writeFile(checkFile, createCheckSource(templates, checkFile, assetsBySlug, usageFile), 'utf8')
    const exitCode = await runChild(require.resolve('tsx/cli'), [checkFile], projectRoot)
    const assetsFailed = reportAssetDiagnostics(templates, discovered, await readUsage(usageFile))
    return exitCode === 0 && assetsFailed ? 1 : exitCode
  } finally {
    await rm(temporaryDirectory, { recursive: true, force: true })
  }
}
