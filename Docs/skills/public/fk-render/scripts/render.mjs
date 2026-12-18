#!/usr/bin/env node
// Renders a FrameKit template through the image render API and saves the PNG locally.
// Usage: node render.mjs <template> [--variant key] [--data JSON] [--data-file path]
//        [--image field=path]... [--out file.png] [--origin url]
// Environment: FRAMEKIT_ORIGIN (default http://localhost:3000), FRAMEKIT_TOKEN (needed when auth is enabled).
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { parseArgs } from 'node:util'

const imageTypes = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif' }

function fail (message) {
  console.error(`render: ${message}`)
  process.exit(1)
}

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    variant: { type: 'string' },
    data: { type: 'string' },
    'data-file': { type: 'string' },
    image: { type: 'string', multiple: true },
    out: { type: 'string' },
    origin: { type: 'string' },
    help: { type: 'boolean', short: 'h' }
  }
})

if (values.help || positionals.length !== 1) {
  console.log('Usage: node render.mjs <template> [--variant key] [--data JSON] [--data-file path] [--image field=path] [--out file.png] [--origin url]')
  process.exit(values.help ? 0 : 1)
}

const template = positionals[0]
let data = {}
try {
  if (values['data-file'] !== undefined) data = JSON.parse(await readFile(values['data-file'], 'utf8'))
  if (values.data !== undefined) data = { ...data, ...JSON.parse(values.data) }
} catch (error) {
  fail(`invalid JSON data: ${error.message}`)
}
if (data === null || typeof data !== 'object' || Array.isArray(data)) fail('data must be a JSON object')

for (const entry of values.image ?? []) {
  const separator = entry.indexOf('=')
  if (separator <= 0) fail(`--image expects field=path, got "${entry}"`)
  const field = entry.slice(0, separator)
  const file = entry.slice(separator + 1)
  const mimeType = imageTypes[path.extname(file).toLowerCase()]
  if (mimeType === undefined) fail(`unsupported image type for ${file}; use PNG, JPEG, WebP, or GIF`)
  data[field] = `data:${mimeType};base64,${(await readFile(file)).toString('base64')}`
}

const origin = (values.origin ?? process.env.FRAMEKIT_ORIGIN ?? 'http://localhost:3000').replace(/\/+$/, '')
const out = values.out ?? `${template.replaceAll('/', '-')}${values.variant ? `-${values.variant}` : ''}.png`
const headers = { 'Content-Type': 'application/json' }
if (process.env.FRAMEKIT_TOKEN) headers.Authorization = `Bearer ${process.env.FRAMEKIT_TOKEN}`

const body = { template, ...(values.variant === undefined ? {} : { variant: values.variant }), data }
let response
try {
  response = await fetch(`${origin}/api/framekit/images/render`, { method: 'POST', headers, body: JSON.stringify(body) })
} catch (error) {
  fail(`could not reach ${origin}: ${error.cause?.message ?? error.message}`)
}

if (!response.ok) {
  const text = await response.text()
  fail(`HTTP ${response.status}: ${text}`)
}

await writeFile(out, Buffer.from(await response.arrayBuffer()))
console.log(path.resolve(out))
