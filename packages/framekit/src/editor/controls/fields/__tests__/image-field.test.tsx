// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { messages as labels } from '@/editor/__tests__/framekit-editor/messages'
import { ImageField } from '@/editor/controls/fields/image-field'
import type { ImageFieldControls, ImageTargetOption } from '@/editor/types'

const field = { key: 'logo', type: 'image' as const, required: true, label: 'Logo' }
const sessionImage = 'data:image/png;base64,aW1hZ2U='
const targets: ImageTargetOption[] = [
  { target: 'variant', shadowedBy: 'content.en.logo' },
  { target: 'default' }
]

function controls (overrides: Partial<ImageFieldControls> = {}): ImageFieldControls {
  return {
    labels,
    source: { value: '', source: 'none' },
    targets: [],
    onUpload: vi.fn().mockResolvedValue(undefined),
    onSave: vi.fn().mockResolvedValue(undefined),
    onReset: vi.fn(),
    ...overrides
  }
}

function uploadFile (input: HTMLElement) {
  const file = new File(['image'], 'logo.png', { type: 'image/png' })
  fireEvent.change(input, { target: { files: [file] } })
  return file
}

afterEach(cleanup)

describe('ImageField', () => {
  it('shows an accessible message when the image fails to render', () => {
    const image = controls({ source: { value: 'broken-image.png', source: 'content' }, sourceLocation: 'content.en.logo' })
    const { rerender } = render(<ImageField field={field} value="broken-image.png" onChange={vi.fn()} image={image} />)

    const input = screen.getByLabelText(field.label)
    expect(input.getAttribute('accept')).toBe('image/png,image/jpeg,image/webp,image/gif')
    expect(input.getAttribute('aria-required')).toBe('true')
    expect(input.closest('label')?.className).toContain('has-focus-visible:ring-3')
    expect(screen.getByText('content.en.logo')).toBeTruthy()

    const preview = screen.getByRole('presentation')
    expect(preview.getAttribute('src')).toBe('broken-image.png')
    fireEvent.error(preview)

    expect(document.querySelector('img')).toBeNull()
    expect(screen.getByText(labels.imageLoadError)).toBeTruthy()
    expect(screen.getByRole('alert').id).toBe('logo-image-error')
    expect(input.getAttribute('aria-describedby')).toBe('logo-image-error')

    rerender(<ImageField field={field} value="recovered-image.png" onChange={vi.fn()} image={image} />)

    expect(screen.getByRole('presentation').getAttribute('src')).toBe('recovered-image.png')
    expect(screen.queryByRole('alert')).toBeNull()
    expect(input.getAttribute('aria-describedby')).toBeNull()
  })

  it('uploads a real file, resets the input, and exposes the pending and resolved states', async () => {
    let resolveUpload!: () => void
    const onUpload = vi.fn(() => new Promise<void>((resolve) => {
      resolveUpload = resolve
    }))
    render(<ImageField field={field} value="" onChange={vi.fn()} image={controls({ onUpload })} />)

    const input = screen.getByLabelText(field.label) as HTMLInputElement
    const file = uploadFile(input)

    expect(onUpload).toHaveBeenCalledExactlyOnceWith(file)
    expect(input.value).toBe('')
    expect(input.disabled).toBe(true)
    expect(screen.getByText(labels.imageUploading)).toBeTruthy()

    resolveUpload()
    await waitFor(() => expect(input.disabled).toBe(false))
    expect(screen.getByText(labels.imageSelect)).toBeTruthy()
  })

  it('recovers after a rejected upload', async () => {
    const onUpload = vi.fn().mockRejectedValue(new Error('upload failed'))
    render(<ImageField field={field} value="" onChange={vi.fn()} image={controls({ onUpload })} />)

    const input = screen.getByLabelText(field.label) as HTMLInputElement
    const file = uploadFile(input)

    expect(input.disabled).toBe(true)
    await waitFor(() => expect(input.disabled).toBe(false))
    expect(onUpload).toHaveBeenCalledExactlyOnceWith(file)
    expect(screen.getByText(labels.imageSelect)).toBeTruthy()
  })

  it('applies a trimmed URL, removes an optional template value, and restores a session edit', () => {
    const optionalField = { ...field, required: false }
    const onChange = vi.fn()
    const onReset = vi.fn()
    const { rerender } = render(<ImageField field={optionalField} value="" onChange={onChange} image={controls({ onReset })} />)

    expect((screen.getByRole('button', { name: labels.imageRemove }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: labels.imageUrl }))
    fireEvent.change(screen.getByRole('textbox', { name: labels.imageUrl }), { target: { value: '  https://example.com/logo.png  ' } })
    fireEvent.click(screen.getByRole('button', { name: labels.imageUrlApply }))
    expect(onChange).toHaveBeenLastCalledWith('https://example.com/logo.png')

    rerender(<ImageField field={optionalField} value="/logo.png" onChange={onChange} image={controls({ onReset, source: { value: '/logo.png', source: 'content' } })} />)
    fireEvent.click(screen.getByRole('button', { name: labels.imageRemove }))
    expect(onChange).toHaveBeenLastCalledWith('')

    rerender(<ImageField field={field} value="/logo.png" onChange={onChange} image={controls({ onReset, source: { value: '/logo.png', source: 'content' } })} />)
    expect(screen.queryByRole('button', { name: labels.imageRemove })).toBeNull()

    rerender(<ImageField field={optionalField} value="/edited.png" onChange={onChange} image={controls({ onReset, source: { value: '/edited.png', source: 'edit' } })} />)
    expect(screen.queryByRole('button', { name: labels.imageRemove })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: labels.imageRestore }))
    expect(onReset).toHaveBeenCalledOnce()
  })

  it('offers file targets only for a session data URL and disables shadowed targets', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined)
    const { rerender } = render(<ImageField field={field} value="/edited.png" onChange={vi.fn()} image={controls({ onSave, targets, source: { value: '/edited.png', source: 'edit' } })} />)

    expect(screen.queryByText(labels.imageTargetSessionHint, { exact: false })).toBeNull()

    rerender(<ImageField field={field} value={sessionImage} onChange={vi.fn()} image={controls({ onSave, source: { value: sessionImage, source: 'edit' } })} />)
    expect(screen.queryByText(labels.imageTargetSessionHint, { exact: false })).toBeNull()

    rerender(<ImageField field={field} value={sessionImage} onChange={vi.fn()} image={controls({ onSave, targets, source: { value: sessionImage, source: 'edit' } })} />)
    const variant = screen.getByRole('button', { name: new RegExp(labels.imageTargetVariant) }) as HTMLButtonElement
    expect(variant.disabled).toBe(true)
    expect(variant.textContent).toContain('content.en.logo tiene prioridad')

    fireEvent.click(screen.getByRole('button', { name: new RegExp(labels.imageTargetDefault) }))
    expect(onSave).toHaveBeenCalledExactlyOnceWith('default')
    await waitFor(() => expect((screen.getByLabelText(field.label) as HTMLInputElement).disabled).toBe(false))
  })
})
