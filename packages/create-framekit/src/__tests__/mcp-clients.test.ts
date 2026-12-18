import { describe, expect, it } from 'vitest'

import { parseMcpClients } from '@/mcp-clients'

describe('parseMcpClients', () => {
  it.each([
    ['all', ['opencode', 'codex', 'claude-code']],
    ['none', []],
    ['', []],
    ['Claude, opencode claude-code', ['opencode', 'claude-code']]
  ])('parses %j', (value, expected) => {
    expect(parseMcpClients(value)).toEqual(expected)
  })

  it('rejects unknown clients', () => {
    expect(() => parseMcpClients('opencode,cursor')).toThrow('Unknown MCP client: cursor')
  })
})
