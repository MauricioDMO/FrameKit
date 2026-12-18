#!/usr/bin/env node
// Measures memory (PSS) and latency of the Studio production server while rendering
// normal and extreme templates. Usage:
//   node tooling/bench/render-memory.mjs [--repo <path>] [--port 3100] [--out <file.json>] [--build-only | --skip-build]
// --build-only builds with the fixtures and exits; a later --skip-build run measures that build.
// --repo lets the same script measure another checkout (for example a worktree of main).

import { spawn } from 'node:child_process'
import { cp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const benchDir = path.dirname(fileURLToPath(import.meta.url))
const args = Object.fromEntries(process.argv.slice(2).reduce((pairs, value, index, list) => {
  if (value.startsWith('--')) pairs.push([value.slice(2), list[index + 1]?.startsWith('--') === false ? list[index + 1] : 'true'])
  return pairs
}, []))
const repo = path.resolve(args.repo ?? path.join(benchDir, '..', '..'))
const port = Number(args.port ?? 3100)
const origin = `http://localhost:${port}`
const studioDir = path.join(repo, 'apps', 'studio')
const fixtureDir = path.join(studioDir, 'src', 'templates', 'zz-bench')
const sampleIntervalMs = 250
const idleCloseWaitMs = 70_000

function run (command, commandArgs, cwd) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, commandArgs, { cwd, stdio: 'inherit', env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1' } })
    child.on('exit', code => code === 0 ? resolve() : reject(new Error(`${command} ${commandArgs.join(' ')} exited with ${code}`)))
  })
}

async function readProcess (pid) {
  try {
    const [stat, cmdline, rollup] = await Promise.all([
      readFile(`/proc/${pid}/stat`, 'utf8'),
      readFile(`/proc/${pid}/cmdline`, 'utf8'),
      readFile(`/proc/${pid}/smaps_rollup`, 'utf8')
    ])
    const ppid = Number(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[1])
    const pss = Number(/^Pss:\s+(\d+)/m.exec(rollup)?.[1] ?? 0) * 1024
    return { pid, ppid, cmd: cmdline.replaceAll('\0', ' '), pss }
  } catch {
    return undefined
  }
}

function classify (cmd) {
  if (/headless_shell|chrom(e|ium)/i.test(cmd)) return 'chromium'
  // Next renames its process title to "next-server (vX)".
  if (/next-server|server\.js/.test(cmd)) return 'server'
  return 'wrapper'
}

async function sampleTree (rootPid) {
  const entries = await readdir('/proc')
  const processes = (await Promise.all(entries.filter(name => /^\d+$/.test(name)).map(name => readProcess(Number(name))))).filter(Boolean)
  const children = new Map()
  for (const item of processes) {
    if (!children.has(item.ppid)) children.set(item.ppid, [])
    children.get(item.ppid).push(item)
  }
  const totals = { server: 0, chromium: 0, wrapper: 0, chromiumProcesses: 0 }
  // Start from the root only: its children are pushed when it is visited, so seeding them too counts every process twice.
  const root = processes.find(item => item.pid === rootPid)
  const stack = root ? [root] : []
  while (stack.length > 0) {
    const item = stack.pop()
    const kind = classify(item.cmd)
    totals[kind] += item.pss
    if (kind === 'chromium') totals.chromiumProcesses += 1
    stack.push(...(children.get(item.pid) ?? []))
  }
  return totals
}

function createSampler (rootPid) {
  let peak = { server: 0, chromium: 0, total: 0 }
  let last = { server: 0, chromium: 0, wrapper: 0, chromiumProcesses: 0 }
  let running = true
  const loop = (async () => {
    while (running) {
      last = await sampleTree(rootPid)
      peak = {
        server: Math.max(peak.server, last.server),
        chromium: Math.max(peak.chromium, last.chromium),
        total: Math.max(peak.total, last.server + last.chromium)
      }
      await new Promise(resolve => setTimeout(resolve, sampleIntervalMs))
    }
  })()
  return {
    reset () { peak = { server: 0, chromium: 0, total: 0 } },
    snapshot () { return { peak: { ...peak }, last: { ...last } } },
    async stop () { running = false; await loop }
  }
}

async function waitForServer (timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${origin}/login`)
      if (response.status < 500) return
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 500))
  }
  throw new Error('Server did not become ready')
}

async function render (request) {
  const started = performance.now()
  const response = await fetch(`${origin}/api/framekit/images/render`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin },
    body: JSON.stringify(request)
  })
  const body = Buffer.from(await response.arrayBuffer())
  const ms = performance.now() - started
  if (response.status !== 200) return { ms, status: response.status, bytes: 0, error: body.toString('utf8').slice(0, 200) }
  const phases = Object.fromEntries((response.headers.get('server-timing') ?? '').split(',').map(entry => /^\s*(\w+);dur=(\d+)/.exec(entry)).filter(Boolean).map(match => [match[1], Number(match[2])]))
  return { ms, status: 200, bytes: body.length, phases }
}

async function runPool (requests, concurrency) {
  const results = []
  let next = 0
  await Promise.all(Array.from({ length: concurrency }, async () => {
    while (next < requests.length) {
      const request = requests[next++]
      results.push(await render(request))
    }
  }))
  return results
}

function percentile (values, ratio) {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.min(sorted.length - 1, Math.ceil(ratio * sorted.length) - 1)]
}

const phaseNames = ['queue', 'browser', 'load', 'ready', 'settle', 'capture', 'encode']
const mb = bytes => Math.round(bytes / 1024 / 1024)

async function createLargePhoto () {
  const require = createRequire(path.join(repo, 'packages', 'framekit', 'package.json'))
  const sharp = require('sharp')
  const width = 3000
  const height = 2000
  const raw = Buffer.alloc(width * height * 3)
  for (let index = 0; index < raw.length; index += 1) raw[index] = (index * 2654435761 >>> 24) ^ ((index / width) & 0xff)
  const jpeg = await sharp(raw, { raw: { width, height, channels: 3 } }).jpeg({ quality: 82 }).toBuffer()
  return `data:image/jpeg;base64,${jpeg.toString('base64')}`
}

async function main () {
  await rm(fixtureDir, { recursive: true, force: true })
  await cp(path.join(benchDir, 'templates'), fixtureDir, { recursive: true })

  let server
  let sampler
  try {
    if (args['skip-build'] !== 'true') {
      await run('pnpm', ['--filter', '@mauriciodmo/framekit', 'build'], repo)
      await run('pnpm', ['--filter', 'studio', 'build'], repo)
    }
    if (args['build-only'] === 'true') return

    const photo = await createLargePhoto()
    const instagram = { template: 'redes-sociales/instagram/promocion-cuadrada' }
    const og = { template: 'og/framekit-home' }
    const scenarios = [
      { name: 'normal: OG 1200x630 x20', requests: Array(20).fill(og), concurrency: 1 },
      { name: 'normal: Instagram 1440x1440 x20', requests: Array(20).fill(instagram), concurrency: 1 },
      { name: 'normal: Instagram x20, 2 en paralelo', requests: Array(20).fill(instagram), concurrency: 2 },
      { name: 'ráfaga: 6 simultáneas (límite 2)', requests: Array(6).fill(instagram), concurrency: 6 },
      { name: 'extremo: efectos 1920x1080 + foto ~5 MB x5', requests: Array(5).fill({ template: 'zz-bench/efectos-pesados', data: { backgroundImage: photo } }), concurrency: 1 },
      { name: 'extremo: banner 7874x2362 + foto x3', requests: Array(3).fill({ template: 'zz-bench/banner-impreso', data: { backgroundImage: photo } }), concurrency: 1 },
      { name: 'extremo: infografía 1080x16000 x3', requests: Array(3).fill({ template: 'zz-bench/infografia-larga' }), concurrency: 1 },
      { name: 'extremo: póster 8192x8192 x2', requests: Array(2).fill({ template: 'zz-bench/poster-maximo' }), concurrency: 1 },
      { name: 'extremo: banner + póster en paralelo', requests: [{ template: 'zz-bench/banner-impreso', data: { backgroundImage: photo } }, { template: 'zz-bench/poster-maximo' }], concurrency: 2 }
    ]

    server = spawn('pnpm', ['--filter', 'studio', 'start'], {
      cwd: repo,
      detached: true,
      stdio: ['ignore', 'ignore', 'inherit'],
      env: {
        ...process.env,
        PORT: String(port),
        HOSTNAME: 'localhost',
        FRAMEKIT_AUTH_ENABLED: 'false',
        FRAMEKIT_DATABASE_PATH: ':memory:',
        FRAMEKIT_RENDER_TIMEOUT_MS: '120000',
        NEXT_TELEMETRY_DISABLED: '1'
      }
    })
    await waitForServer()
    sampler = createSampler(server.pid)
    await new Promise(resolve => setTimeout(resolve, 5_000))

    const results = []
    const idle = sampler.snapshot()
    results.push({ name: 'reposo tras arrancar', peak: idle.peak, end: idle.last })

    for (const scenario of scenarios) {
      sampler.reset()
      process.stderr.write(`→ ${scenario.name}\n`)
      const renders = await runPool(scenario.requests, scenario.concurrency)
      await new Promise(resolve => setTimeout(resolve, 1_000))
      const { peak, last } = sampler.snapshot()
      const ok = renders.filter(item => item.status === 200)
      const statuses = renders.reduce((counts, item) => ({ ...counts, [item.status]: (counts[item.status] ?? 0) + 1 }), {})
      results.push({
        name: scenario.name,
        statuses,
        latency: { p50: percentile(ok.map(item => item.ms), 0.5), p95: percentile(ok.map(item => item.ms), 0.95), max: Math.max(0, ...ok.map(item => item.ms)) },
        pngBytes: ok[0]?.bytes ?? 0,
        phases: Object.fromEntries(phaseNames.map(name => [name, percentile(ok.map(item => item.phases?.[name]).filter(value => value !== undefined), 0.5)])),
        errors: renders.filter(item => item.error).map(item => item.error).slice(0, 2),
        peak,
        end: last
      })
    }

    sampler.reset()
    process.stderr.write(`→ esperando ${idleCloseWaitMs / 1000}s de inactividad\n`)
    await new Promise(resolve => setTimeout(resolve, idleCloseWaitMs))
    const after = sampler.snapshot()
    results.push({ name: `reposo tras ${idleCloseWaitMs / 1000}s sin renders`, peak: after.peak, end: after.last })

    const report = { repo, date: new Date().toISOString(), results }
    if (args.out) await writeFile(args.out, `${JSON.stringify(report, null, 2)}\n`)

    console.log('\n| Escenario | Estados | p50 ms | p95 ms | PNG MB | Pico server MB | Pico Chromium MB | Pico total MB | Final total MB | Procesos Chromium al final |')
    console.log('|---|---|---|---|---|---|---|---|---|---|')
    for (const item of results) {
      const statuses = item.statuses ? Object.entries(item.statuses).map(([code, count]) => `${code}×${count}`).join(' ') : '—'
      const latency = item.latency ?? { p50: 0, p95: 0 }
      console.log(`| ${item.name} | ${statuses} | ${Math.round(latency.p50) || '—'} | ${Math.round(latency.p95) || '—'} | ${item.pngBytes ? (item.pngBytes / 1024 / 1024).toFixed(1) : '—'} | ${mb(item.peak.server)} | ${mb(item.peak.chromium)} | ${mb(item.peak.total)} | ${mb(item.end.server + item.end.chromium)} | ${item.end.chromiumProcesses} |`)
    }
    console.log(`\n| Escenario (mediana ms por fase) | ${phaseNames.join(' | ')} |`)
    console.log(`|---|${phaseNames.map(() => '---').join('|')}|`)
    for (const item of results.filter(entry => entry.phases)) console.log(`| ${item.name} | ${phaseNames.map(name => item.phases[name] || '—').join(' | ')} |`)
    for (const item of results.filter(entry => entry.errors?.length)) console.log(`\n${item.name}: ${item.errors.join(' | ')}`)
  } finally {
    await sampler?.stop()
    if (server?.pid) {
      try { process.kill(-server.pid, 'SIGTERM') } catch {}
    }
    await rm(fixtureDir, { recursive: true, force: true })
  }
}

main().catch(error => {
  console.error(error)
  process.exitCode = 1
})
