// @vitest-environment node

import { renderToString } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { QRCode } from '@/qr'

describe('QRCode on the server', () => {
  it('renders the code as SVG paths without a DOM or canvas', () => {
    const html = renderToString(<QRCode value="https://example.com" />)

    expect(html).toMatch(/<svg[^>]*>.*<path[^>]* d="M/)
    expect(html).not.toContain('<canvas')
  })
})
