import { access, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { createProject, updateSkills } from '@/project'

const temporaryDirectories: string[] = []

async function createTemporaryDirectory (prefix: string): Promise<string> {
  const directory = await mkdtemp(path.join(os.tmpdir(), prefix))
  temporaryDirectories.push(directory)
  return directory
}

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) =>
      rm(directory, { recursive: true, force: true })
    )
  )
})

describe('create-framekit project helpers', () => {
  it('creates a project without installing dependencies', async () => {
    const root = await createTemporaryDirectory('create-framekit-project-')
    const destination = await createProject(path.join(root, 'project'), 'pnpm', {
      installDependencies: false,
      runApproveBuilds: false,
      initGit: false
    })

    expect(destination).toBe(path.join(root, 'project'))
    await expect(readFile(path.join(destination, 'package.json'), 'utf8')).resolves.toContain('@mauriciodmo/framekit')
    await expect(readFile(path.join(destination, '.gitignore'), 'utf8')).resolves.toContain('.framekit-data/')
    expect((await readdir(path.join(destination, '.agents', 'skills'))).sort()).toEqual([
      'fk-brand',
      'fk-design',
      'fk-render',
      'fk-setup',
      'fk-studio',
      'fk-templates'
    ])
    for (const file of ['opencode.json', '.mcp.json', '.codex']) {
      await expect(access(path.join(destination, file))).rejects.toThrow()
    }
  })

  it('writes MCP client configuration for the selected clients', async () => {
    const root = await createTemporaryDirectory('create-framekit-mcp-')
    const destination = await createProject(path.join(root, 'project'), 'pnpm', {
      installDependencies: false,
      runApproveBuilds: false,
      initGit: false,
      mcpClients: ['opencode', 'codex', 'claude-code']
    })
    const url = 'http://localhost:3000/api/mcp'

    const opencode = JSON.parse(await readFile(path.join(destination, 'opencode.json'), 'utf8'))
    expect(opencode.mcp.servers.framekit).toEqual({
      type: 'remote',
      url,
      oauth: false,
      headers: { Authorization: 'Bearer {env:FRAMEKIT_TOKEN}' }
    })

    const claude = JSON.parse(await readFile(path.join(destination, '.mcp.json'), 'utf8'))
    expect(claude.mcpServers.framekit).toEqual({
      type: 'http',
      url,
      // eslint-disable-next-line no-template-curly-in-string -- Claude Code expands this literally
      headers: { Authorization: 'Bearer ${FRAMEKIT_TOKEN:-}' }
    })

    const codex = (await readFile(path.join(destination, '.codex', 'config.toml'), 'utf8')).split('\n')
    expect(codex).toEqual(expect.arrayContaining([
      '[mcp_servers.framekit]',
      `url = "${url}"`,
      'bearer_token_env_var = "FRAMEKIT_TOKEN"'
    ]))
  })

  it('rejects an existing destination', async () => {
    const root = await createTemporaryDirectory('create-framekit-existing-')
    const destination = path.join(root, 'project')
    await mkdir(destination)

    await expect(
      createProject(destination, 'pnpm', {
        installDependencies: false,
        runApproveBuilds: false,
        initGit: false
      })
    ).rejects.toThrow('The directory already exists')
  })

  it('updates official skills and preserves custom skills', async () => {
    const root = await createTemporaryDirectory('create-framekit-skills-')
    const project = path.join(root, 'project')
    const skillsDirectory = path.join(project, '.agents', 'skills')

    await mkdir(path.join(skillsDirectory, 'custom-skill'), { recursive: true })
    await mkdir(path.join(skillsDirectory, 'fk-setup'), { recursive: true })
    await writeFile(path.join(skillsDirectory, 'custom-skill', 'SKILL.md'), 'custom', 'utf8')
    await writeFile(path.join(skillsDirectory, 'fk-setup', 'SKILL.md'), 'replace me', 'utf8')

    expect(await updateSkills(project)).toBe(project)
    expect((await readdir(skillsDirectory)).sort()).toEqual([
      'custom-skill',
      'fk-brand',
      'fk-design',
      'fk-render',
      'fk-setup',
      'fk-studio',
      'fk-templates'
    ])
    await expect(readFile(path.join(skillsDirectory, 'custom-skill', 'SKILL.md'), 'utf8')).resolves.toBe('custom')
    await expect(readFile(path.join(skillsDirectory, 'fk-setup', 'SKILL.md'), 'utf8')).resolves.toContain('name: fk-setup')
  })

  it('reports a missing project for update-skills', async () => {
    const root = await createTemporaryDirectory('create-framekit-missing-')

    await expect(updateSkills(path.join(root, 'missing'))).rejects.toThrow(
      'The project directory does not exist'
    )
  })
})
