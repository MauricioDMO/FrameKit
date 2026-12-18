import { createRequire } from 'node:module'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { findTemplateAssets } from '@/tooling/discovery/find-assets'
import type { DiscoveredTemplate } from '@/tooling/discovery/types'
import type { TemplateAssetManifest } from '@/types'
import { generate } from './generate'
import { runChild } from './run-child'

const require = createRequire(import.meta.url)

function createCheckSource (
  templates: readonly DiscoveredTemplate[],
  checkFile: string,
  assetsBySlug: Readonly<Record<string, TemplateAssetManifest>>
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
import { resolveTemplateData, validateTemplateData, validateTemplateDefinition } from '@mauriciodmo/framekit'

const templates = [
${entries.join('\n')}
] as const

let failed = false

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

if (failed) process.exitCode = 1
`
}

export async function check (projectRoot: string): Promise<number> {
  const templates = await generate(projectRoot)
  const assetsBySlug = Object.fromEntries(
    await Promise.all(templates.map(async (template) => [
      template.slug,
      (await findTemplateAssets(template.absolutePath, template.slug)).manifest
    ] as const))
  )
  const framekitDirectory = path.join(projectRoot, '.framekit')
  await mkdir(framekitDirectory, { recursive: true })
  const temporaryDirectory = await mkdtemp(path.join(framekitDirectory, 'check-'))
  const checkFile = path.join(temporaryDirectory, 'templates.mts')

  try {
    await writeFile(checkFile, createCheckSource(templates, checkFile, assetsBySlug), 'utf8')
    return await runChild(require.resolve('tsx/cli'), [checkFile], projectRoot)
  } finally {
    await rm(temporaryDirectory, { recursive: true, force: true })
  }
}
