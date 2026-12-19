import type { ImageFieldDescriptor } from '@/types'

export function image (params: Omit<ImageFieldDescriptor, 'kind'>): ImageFieldDescriptor {
  return Object.freeze({ kind: 'image', ...params }) as ImageFieldDescriptor
}
