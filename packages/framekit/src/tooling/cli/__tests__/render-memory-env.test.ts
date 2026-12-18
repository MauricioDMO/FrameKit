// @vitest-environment node

import { describe, expect, it } from 'vitest'

import { renderMemoryEnv, shouldRelaunchWithRenderMemoryEnv } from '@/tooling/cli/render-memory-env'

const env = (values: Record<string, string>) => values as NodeJS.ProcessEnv
const allVariables = env({ ...renderMemoryEnv })
const oneMissing = env({ MALLOC_MMAP_THRESHOLD_: '131072', MALLOC_TRIM_THRESHOLD_: '131072' })

describe('shouldRelaunchWithRenderMemoryEnv', () => {
  it.each([
    ['glibc without the variables', env({}), true, false, true],
    ['glibc with one variable missing', oneMissing, true, false, true],
    ['glibc with every variable already set', allVariables, true, false, false],
    ['a non-glibc platform (macOS, Windows, musl)', env({}), false, false, false],
    ['an attached debugger', env({}), true, true, false]
  ])('relaunch for %s', (_case, processEnv, glibc, inspecting, expected) => {
    expect(shouldRelaunchWithRenderMemoryEnv({ env: processEnv, glibc, inspecting })).toBe(expected)
  })
})
