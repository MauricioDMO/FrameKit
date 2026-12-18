import { emitKeypressEvents } from 'node:readline'
import { createInterface } from 'node:readline/promises'

import { mcpClientLabel, mcpClients, parseMcpClients, type McpClient } from './mcp-clients.js'
import { bold, cyan, dim, green, red } from './terminal.js'

export type PackageManager = 'pnpm' | 'npm'

async function ask (label: string, hint?: string): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  const suffix = hint ? ` ${dim(`(${hint})`)}` : ''
  const answer = await rl.question(`${cyan('?')} ${bold(label)}${suffix}: `)
  rl.close()
  return answer.trim()
}

export async function promptProjectName (): Promise<string> {
  return ask('Project name')
}

export async function promptPackageManager (): Promise<PackageManager> {
  const trimmed = (await ask('Package manager', 'pnpm/npm, default: pnpm')).toLowerCase()
  if (trimmed === 'npm') return 'npm'
  return 'pnpm'
}

export async function promptInstallDependencies (): Promise<boolean> {
  const trimmed = (await ask('Install dependencies', 'Y/n')).toLowerCase()
  if (trimmed === 'n') return false
  return true
}

export async function promptApproveBuilds (): Promise<boolean> {
  const trimmed = (await ask('Run pnpm approve-builds', 'Y/n')).toLowerCase()
  if (trimmed === 'n') return false
  return true
}

export async function promptInitGit (): Promise<boolean> {
  const trimmed = (await ask('Initialize a Git repository', 'Y/n')).toLowerCase()
  if (trimmed === 'n') return false
  return true
}

interface Choice<T> {
  value: T
  label: string
}

/** Arrow keys move, space toggles, `a` toggles all, enter confirms. Requires a TTY on stdin. */
async function selectMany<T> (label: string, choices: readonly Choice<T>[]): Promise<T[]> {
  const input = process.stdin
  const output = process.stdout
  const selected = new Set<number>()
  let cursor = 0
  let confirmed = false

  const lines = (): string[] => choices.map((choice, index) => {
    const pointer = index === cursor ? cyan('❯') : ' '
    const mark = selected.has(index) ? green('◉') : dim('◯')
    return `${pointer} ${mark} ${choice.label}`
  })

  output.write(`${cyan('?')} ${bold(label)} ${dim('(↑/↓ move, space select, a all, enter confirm)')}\n`)
  output.write('\u001b[?25l')
  output.write(`${lines().join('\n')}\n`)

  const redraw = (): void => {
    output.write(`\u001b[${choices.length}A\u001b[J${lines().join('\n')}\n`)
  }

  emitKeypressEvents(input)
  const wasRaw = input.isRaw
  input.setRawMode(true)
  input.resume()

  try {
    return await new Promise<T[]>((resolve, reject) => {
      const onKeypress = (_text: string | undefined, key: { name?: string, ctrl?: boolean } | undefined): void => {
        if (key?.ctrl === true && key.name === 'c') {
          input.off('keypress', onKeypress)
          reject(new Error('Project creation cancelled.'))
          return
        }
        if (key?.name === 'up' || key?.name === 'k') cursor = (cursor + choices.length - 1) % choices.length
        else if (key?.name === 'down' || key?.name === 'j') cursor = (cursor + 1) % choices.length
        else if (key?.name === 'space') {
          if (selected.has(cursor)) selected.delete(cursor)
          else selected.add(cursor)
        } else if (key?.name === 'a') {
          const all = selected.size === choices.length
          selected.clear()
          if (!all) choices.forEach((_choice, index) => selected.add(index))
        } else if (key?.name === 'return' || key?.name === 'enter') {
          input.off('keypress', onKeypress)
          confirmed = true
          resolve(choices.filter((_choice, index) => selected.has(index)).map((choice) => choice.value))
          return
        } else {
          return
        }
        redraw()
      }
      input.on('keypress', onKeypress)
    })
  } finally {
    input.setRawMode(wasRaw)
    input.pause()
    const summary = choices.filter((_choice, index) => selected.has(index)).map((choice) => choice.label).join(', ')
    output.write(`\u001b[${choices.length + 1}A\u001b[J\u001b[?25h`)
    if (confirmed) output.write(`${cyan('?')} ${bold(label)}: ${summary || dim('none')}\n`)
  }
}

export async function promptMcpClients (): Promise<McpClient[]> {
  if (process.stdin.isTTY) {
    return selectMany(
      'Configure the FrameKit MCP server in this project for',
      mcpClients.map((client) => ({ value: client, label: mcpClientLabel(client) }))
    )
  }

  for (;;) {
    const answer = await ask(
      'Configure the FrameKit MCP server in this project for',
      `${mcpClients.join(', ')}, all; comma-separated, default: none`
    )
    try {
      return parseMcpClients(answer)
    } catch (error) {
      console.log(red(error instanceof Error ? error.message : String(error)))
    }
  }
}
