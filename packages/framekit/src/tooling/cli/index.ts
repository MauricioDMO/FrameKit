#!/usr/bin/env node

import path from 'node:path'
import process from 'node:process'

import { installBrowser } from './browser'
import { build, start } from './production'
import { check } from './check'
import { dev } from './dev'
import { generate } from './generate'
import { migrateAssets } from './migrate-assets'
import { shouldRelaunchWithRenderMemoryEnv, withRenderMemoryEnv } from './render-memory-env'
import { runChild } from './run-child'
import { assertSupportedRuntime } from './runtime'

const usage = 'Uso: framekit <generate|check|dev|build|start|migrate-assets> | framekit browser install [--with-deps]'

async function main (): Promise<void> {
  assertSupportedRuntime()
  const [command, ...extraArguments] = process.argv.slice(2)
  if (!command) throw new Error(usage)

  const projectRoot = process.cwd()

  if (command === 'browser') {
    const [subcommand, ...browserArguments] = extraArguments
    const withDeps = browserArguments.length === 1 && browserArguments[0] === '--with-deps'
    if (subcommand !== 'install' || (browserArguments.length > 0 && !withDeps)) throw new Error(usage)

    process.exitCode = await installBrowser(projectRoot, withDeps)
    return
  }

  if (extraArguments.length > 0) throw new Error(usage)

  switch (command) {
    case 'generate':
      await generate(projectRoot)
      return
    case 'check':
      process.exitCode = await check(projectRoot)
      return
    case 'dev':
      // The dev server renders in this process, so relaunch it once with the allocator tuning.
      if (shouldRelaunchWithRenderMemoryEnv({ env: process.env })) {
        process.exitCode = await runChild(process.argv[1], process.argv.slice(2), projectRoot, withRenderMemoryEnv(process.env), process.execArgv)
        return
      }
      await dev(projectRoot)
      return
    case 'build':
      process.exitCode = await build(projectRoot)
      return
    case 'start':
      process.exitCode = await start(projectRoot)
      return
    case 'migrate-assets': {
      const moves = await migrateAssets(projectRoot)
      for (const move of moves) console.log(`${path.relative(projectRoot, move.from)} → ${path.relative(projectRoot, move.to)}`)
      console.log(moves.length === 0 ? 'No hay assets con la estructura obsoleta.' : `${moves.length} asset(s) movidos. Ejecuta framekit check para revisar scope y conflictos.`)
      return
    }
    default:
      throw new Error(usage)
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
})
