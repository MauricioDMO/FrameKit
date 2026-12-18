import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

export const mcpClients = ['opencode', 'codex', 'claude-code'] as const

export type McpClient = typeof mcpClients[number]

const serverName = 'framekit'
const serverUrl = 'http://localhost:3000/api/mcp'
const tokenVariable = 'FRAMEKIT_TOKEN'

interface McpClientConfig {
  label: string
  file: string
  content: string
}

function json (value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`
}

// Each client reads the API token from FRAMEKIT_TOKEN. In open mode the server ignores the header,
// so the same file works before and after authentication is enabled.
const configs: Record<McpClient, McpClientConfig> = {
  opencode: {
    label: 'OpenCode',
    file: 'opencode.json',
    content: json({
      $schema: 'https://opencode.ai/config.json',
      mcp: {
        servers: {
          [serverName]: {
            type: 'remote',
            url: serverUrl,
            oauth: false,
            headers: { Authorization: `Bearer {env:${tokenVariable}}` }
          }
        }
      }
    })
  },
  codex: {
    label: 'Codex',
    file: path.join('.codex', 'config.toml'),
    content: [
      '# Codex loads this project configuration only after you trust the project.',
      `[mcp_servers.${serverName}]`,
      `url = "${serverUrl}"`,
      `bearer_token_env_var = "${tokenVariable}"`,
      ''
    ].join('\n')
  },
  'claude-code': {
    label: 'Claude Code',
    file: '.mcp.json',
    content: json({
      mcpServers: {
        [serverName]: {
          type: 'http',
          url: serverUrl,
          headers: { Authorization: `Bearer \${${tokenVariable}:-}` }
        }
      }
    })
  }
}

const aliases: Record<string, McpClient> = {
  opencode: 'opencode',
  codex: 'codex',
  'claude-code': 'claude-code',
  claude: 'claude-code'
}

/** Parses a comma-separated client list such as `opencode,claude-code`, `all`, or `none`. */
export function parseMcpClients (value: string): McpClient[] {
  const names = value.toLowerCase().split(/[\s,]+/).filter(Boolean)
  if (names.length === 0 || (names.length === 1 && names[0] === 'none')) return []
  if (names.length === 1 && names[0] === 'all') return [...mcpClients]

  const selected = new Set<McpClient>()
  for (const name of names) {
    const client = aliases[name]
    if (client === undefined) {
      throw new Error(`Unknown MCP client: ${name}. Use ${mcpClients.join(', ')}, all, or none.`)
    }
    selected.add(client)
  }
  return mcpClients.filter((client) => selected.has(client))
}

export function mcpClientLabel (client: McpClient): string {
  return configs[client].label
}

export function describeMcpClient (client: McpClient): string {
  return `${configs[client].label} (${configs[client].file})`
}

export async function writeMcpClientConfigs (target: string, clients: readonly McpClient[]): Promise<void> {
  for (const client of clients) {
    const file = path.join(target, configs[client].file)
    await mkdir(path.dirname(file), { recursive: true })
    await writeFile(file, configs[client].content, { encoding: 'utf8', flag: 'wx' })
  }
}
