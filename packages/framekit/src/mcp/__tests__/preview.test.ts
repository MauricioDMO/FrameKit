import { describe, expect, it } from 'vitest'

import { previewScale } from '@/mcp/preview'

const outputSize = (width: number, height: number, size?: number) => {
  const scale = previewScale(width, height, size)
  return [Math.round(width * scale), Math.round(height * scale)]
}

describe('previewScale', () => {
  it('spends the pixel budget on the canvas area, so posters and squares shrink to size×size', () => {
    expect(outputSize(8192, 8192)).toEqual([512, 512])
    expect(outputSize(1200, 630, 256)).toEqual([353, 185])
  })

  it('keeps wide banners legible by capping the long side instead of collapsing the short one', () => {
    expect(outputSize(3000, 250)).toEqual([1568, 131])
    expect(outputSize(1080, 19200)).toEqual([88, 1568])
  })

  it('never upscales canvases already inside the budget', () => {
    expect(previewScale(728, 90)).toBe(1)
  })
})
