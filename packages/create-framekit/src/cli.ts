#!/usr/bin/env node

import { realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

import {
  promptProjectName,
  promptPackageManager,
  promptInstallDependencies,
  promptApproveBuilds,
  promptInitGit,
  promptMcpClients,
  type PackageManager
} from './prompts.js'
import { describeMcpClient, parseMcpClients, type McpClient } from './mcp-clients.js'
import { detectPackageManager } from './package-manager.js'
import { createProject, updateSkills } from './project.js'
import { assertSupportedNodeRuntime, assertSupportedPackageManager } from './runtime.js'
import { bold, cyan, dim, green, red } from './terminal.js'

const USAGE = 'Usage: create-framekit [project-directory] [-y|-n] [--mcp <clients>] | create-framekit update-skills [project-directory]'

type Answer = boolean | undefined

interface ParsedArgs {
  command: 'create' | 'update-skills'
  projectName?: string
  answer: Answer
  mcpClients?: McpClient[]
}

function parseArgs (args: string[]): ParsedArgs {
  if (args[0] === 'update-skills') {
    if (args.length > 2 || args[1]?.startsWith('-')) throw new Error(USAGE)
    return { command: 'update-skills', projectName: args[1], answer: undefined }
  }

  let projectName: string | undefined
  let answer: Answer
  let mcpClients: McpClient[] | undefined

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index]
    if (arg === '--mcp' || arg.startsWith('--mcp=')) {
      const value = arg === '--mcp' ? args[++index] : arg.slice('--mcp='.length)
      if (value === undefined || mcpClients !== undefined) throw new Error(USAGE)
      mcpClients = parseMcpClients(value)
      continue
    }

    if (arg === '-y' || arg === '-n') {
      const nextAnswer = arg === '-y'
      if (answer !== undefined && answer !== nextAnswer) throw new Error(USAGE)
      answer = nextAnswer
      continue
    }

    if (arg.startsWith('-') || projectName !== undefined) throw new Error(USAGE)
    projectName = arg.trim()
  }

  return { command: 'create', projectName, answer, mcpClients }
}

function devCommand (pm: PackageManager): string {
  return pm === 'npm' ? 'npm run dev' : 'pnpm dev'
}

export async function main (args = process.argv.slice(2)): Promise<void> {
  assertSupportedNodeRuntime()
  const parsed = parseArgs(args)

  if (parsed.command === 'update-skills') {
    const target = await updateSkills(parsed.projectName)
    console.log(`${green('Done!')} Updated FrameKit skills in ${target}.`)
    return
  }

  console.log()
  console.log(`${bold(cyan('FrameKit'))} ${dim('project creator')}`)
  console.log(dim('Create a new project from the official starter template.'))
  console.log()

  const projectName =
    parsed.projectName ||
    (parsed.answer === undefined ? await promptProjectName() : 'framekit')

  const detected = detectPackageManager()
  const packageManager: PackageManager =
    detected ??
    (parsed.answer === undefined ? await promptPackageManager() : 'pnpm')

  assertSupportedPackageManager(packageManager)

  const installDependencies =
    parsed.answer ?? (await promptInstallDependencies())

  let runApproveBuilds = false
  if (packageManager === 'pnpm' && installDependencies) {
    runApproveBuilds = parsed.answer ?? (await promptApproveBuilds())
  }

  const initGit = parsed.answer ?? (await promptInitGit())

  // -y and -n keep the default of no MCP client configuration; --mcp selects clients explicitly.
  const mcpClients =
    parsed.mcpClients ??
    (parsed.answer === undefined ? await promptMcpClients() : [])

  console.log()
  console.log(dim('Creating project...'))

  const target = await createProject(projectName, packageManager, {
    installDependencies,
    runApproveBuilds,
    initGit,
    mcpClients
  })

  const displayPath = path.isAbsolute(projectName)
    ? target
    : path.relative(process.cwd(), target) || '.'

  console.log()
  console.log(`${green('Done!')} ${bold('Your FrameKit project is ready.')}`)
  console.log()
  console.log(dim('Next steps:'))
  console.log(`  ${cyan('$')} cd ${JSON.stringify(displayPath)}`)
  console.log(`  ${cyan('$')} ${devCommand(packageManager)}`)

  if (mcpClients.length > 0) {
    console.log()
    console.log(dim('MCP server configured for:'))
    for (const client of mcpClients) console.log(`  ${describeMcpClient(client)}`)
    console.log(dim('It connects to http://localhost:3000/api/mcp while the project runs.'))
    console.log(dim('With FRAMEKIT_AUTH_ENABLED=true, export FRAMEKIT_TOKEN with a FrameKit API token.'))
    if (mcpClients.includes('codex')) console.log(dim('Codex loads .codex/config.toml after you trust the project.'))
  }
}

const invokedFile = process.argv[1]
if (invokedFile && realpathSync(invokedFile) === realpathSync(fileURLToPath(import.meta.url))) {
  main().catch((error: unknown) => {
    console.error(red(error instanceof Error ? error.message : String(error)))
    process.exitCode = 1
  })
}
