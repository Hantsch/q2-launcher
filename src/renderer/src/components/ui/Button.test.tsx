// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { IconButton } from './Button'

afterEach(() => {
  cleanup()
})

describe('IconButton', () => {
  it('an icon button with a shortcut names its key in the tooltip but not in its name', () => {
    render(<IconButton label="Play" shortcut={{ label: 'Space', aria: 'Space' }} />)
    const button = screen.getByRole('button', { name: 'Play' })
    expect(button.getAttribute('title')).toBe('Play (Space)')
    expect(button.getAttribute('aria-keyshortcuts')).toBe('Space')
  })

  it('an icon button without a shortcut keeps its label as the tooltip', () => {
    render(<IconButton label="Play" />)
    const button = screen.getByRole('button', { name: 'Play' })
    expect(button.getAttribute('title')).toBe('Play')
    expect(button.hasAttribute('aria-keyshortcuts')).toBe(false)
  })
})
