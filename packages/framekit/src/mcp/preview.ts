import sharp from 'sharp'

import type { RenderRegion } from '@/server/render-image'

export const defaultPreviewSize = 512
export const minPreviewSize = 128
export const maxPreviewSize = 1024
/** Longest side vision models keep without downscaling (Claude resizes beyond 1568 px). */
export const maxPreviewSide = 1568
export const previewQuality = 70

/**
 * Scale for a preview of `width` x `height` template pixels: at most `size`² output pixels
 * (the context cost), at most `maxPreviewSide` per side, never upscaled. A pixel budget instead
 * of a longest-side limit keeps extreme aspect ratios such as wide banners legible.
 */
export function previewScale (width: number, height: number, size: number = defaultPreviewSize): number {
  return Math.min(1, size / Math.sqrt(width * height), maxPreviewSide / Math.max(width, height))
}

export function isRegionInside (region: RenderRegion, width: number, height: number): boolean {
  return region.x + region.width <= width && region.y + region.height <= height
}

export async function readImageSize (bytes: Buffer): Promise<{ width: number; height: number }> {
  const { width, height } = await sharp(bytes).metadata()
  return { width, height }
}
