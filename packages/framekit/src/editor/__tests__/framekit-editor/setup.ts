import { cleanup } from '@testing-library/react'
import { afterEach, beforeEach, vi } from 'vitest'

export function setupFrameKitEditorTests () {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
  })
  afterEach(() => {
    cleanup()
    localStorage.clear()
    sessionStorage.clear()
    vi.clearAllMocks()
  })
}
