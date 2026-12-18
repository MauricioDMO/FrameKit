import inspector from 'node:inspector'
import process from 'node:process'

// After large frees glibc raises its mmap threshold and keeps later render buffers
// (screenshots, libvips) in heap arenas it never returns to the OS. Fixing the threshold
// halves the server's idle memory after extreme renders with no latency change.
// Ignored by non-glibc allocators.
export const renderMemoryEnv = {
  MALLOC_ARENA_MAX: '2',
  MALLOC_MMAP_THRESHOLD_: '131072',
  MALLOC_TRIM_THRESHOLD_: '131072'
} as const

/** Values already present in `env` take precedence over the defaults. */
export function withRenderMemoryEnv (env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return { ...renderMemoryEnv, ...env }
}

/** glibc reads these variables only at process start, so a process missing any must be relaunched. */
export function lacksRenderMemoryEnv (env: NodeJS.ProcessEnv): boolean {
  return Object.keys(renderMemoryEnv).some((key) => env[key] === undefined)
}

function runsOnGlibc (): boolean {
  if (process.platform !== 'linux') return false
  const report = process.report?.getReport() as { header?: { glibcVersionRuntime?: string } } | undefined
  return typeof report?.header?.glibcVersionRuntime === 'string'
}

export interface RenderMemoryRelaunchContext {
  env: NodeJS.ProcessEnv
  glibc: boolean
  inspecting: boolean
}

/**
 * Relaunching costs an idle parent process, so only do it where the variables take effect (glibc)
 * and never while a debugger is attached: the child would inherit the inspector flags, fail to bind
 * the port, and leave breakpoints on a parent that runs no application code.
 */
export function shouldRelaunchWithRenderMemoryEnv (
  context: Partial<RenderMemoryRelaunchContext> & Pick<RenderMemoryRelaunchContext, 'env'>
): boolean {
  if (!lacksRenderMemoryEnv(context.env)) return false
  if (context.inspecting ?? inspector.url() !== undefined) return false
  return context.glibc ?? runsOnGlibc()
}
