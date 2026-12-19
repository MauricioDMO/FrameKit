// @vitest-environment jsdom

import { fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { defineTemplate, field } from '@/index'

import { renderDefinition } from './fixtures'
import { messages } from './messages'
import { setupFrameKitEditorTests } from './setup'

setupFrameKitEditorTests()
afterEach(() => vi.unstubAllGlobals())

const sessionImage = 'data:image/png;base64,aW1hZ2U='

function logoDefinition (logo?: string) {
  return defineTemplate({
    meta: { title: 'Image editor test' },
    width: 100,
    height: 100,
    fields: { logo: field.image({ label: 'Logo' }) },
    content: { en: logo === undefined ? {} : { logo } },
    variants: { default: 'en' },
    render: ({ data }) => <span>{data.logo}</span>
  })
}

function uploadLogo (file = new File(['image'], 'logo.png', { type: 'image/png' })) {
  fireEvent.change(screen.getByLabelText('Logo'), { target: { files: [file] } })
}

describe('FrameKitEditor image upload', () => {
  it('keeps an uploaded image in the session until it is restored', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    renderDefinition(logoDefinition())

    uploadLogo()

    await waitFor(() => expect(screen.getByRole('presentation').getAttribute('src')).toBe(sessionImage))
    expect(screen.getByText(messages.imageSourceEdit)).toBeTruthy()
    expect(fetchMock).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: messages.imageRestore }))
    expect(screen.queryByRole('presentation')).toBeNull()
    expect(screen.getByText(messages.imageSourceNone)).toBeTruthy()
  })

  it('posts the session image to a variant file and shows a localized accessible error when it fails', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 413 })
    vi.stubGlobal('fetch', fetchMock)
    renderDefinition(logoDefinition())
    const input = screen.getByLabelText('Logo') as HTMLInputElement

    uploadLogo()
    fireEvent.click(await screen.findByRole('button', { name: new RegExp(messages.imageTargetVariant) }))

    await waitFor(() => expect(screen.getByText(messages.imageUploadError)).toBeTruthy())
    expect(input.getAttribute('aria-invalid')).toBe('true')
    expect(input.getAttribute('aria-describedby')).toBe('logo-error')
    expect(screen.getByText(messages.imageUploadError).id).toBe('logo-error')
    expect(screen.getByRole('presentation').getAttribute('src')).toBe(sessionImage)
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith('/framekit/assets', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        templateSlug: 'social/campaign',
        target: 'variant',
        variant: 'en',
        fieldKey: 'logo',
        mimeType: 'image/png',
        data: 'aW1hZ2U='
      })
    })
  })

  it('confirms a saved image with a toast after the editor reloads', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 201 }))
    const { unmount } = renderDefinition(logoDefinition())

    uploadLogo()
    fireEvent.click(await screen.findByRole('button', { name: messages.imageTargetDefault }))
    await waitFor(() => expect(screen.queryByText(messages.imageSourceEdit)).toBeNull())
    expect(screen.queryByText(messages.imageSaved)).toBeNull()

    // jsdom cannot reload, so mount the editor again as the reloaded page would.
    unmount()
    renderDefinition(logoDefinition())
    expect(await screen.findByText(messages.imageSaved)).toBeTruthy()
  })

  it('rejects images over 8 MB before reading them', async () => {
    renderDefinition(logoDefinition())
    const file = new File(['image'], 'logo.png', { type: 'image/png' })
    Object.defineProperty(file, 'size', { value: 8_000_001 })

    uploadLogo(file)

    await waitFor(() => expect(screen.getByText(messages.imageTooLarge)).toBeTruthy())
    expect(screen.queryByRole('presentation')).toBeNull()
  })

  it('disables file targets that variant content would shadow', async () => {
    renderDefinition(logoDefinition('/assets/logo.svg'))

    uploadLogo()

    const variant = await screen.findByRole('button', { name: new RegExp(messages.imageTargetVariant) }) as HTMLButtonElement
    const fallback = screen.getByRole('button', { name: new RegExp(messages.imageTargetDefault) }) as HTMLButtonElement
    expect(variant.disabled).toBe(true)
    expect(fallback.disabled).toBe(true)
    expect(variant.textContent).toContain('content.en.logo tiene prioridad')
    expect(fallback.textContent).toContain('content.en.logo tiene prioridad')
  })
})
