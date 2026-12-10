// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { useEffect } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { FullWindowLayer } from './FullWindowLayer'

afterEach(() => {
  cleanup()
})

describe('FullWindowLayer', () => {
  it('switching active keeps the same child instance', () => {
    let mounts = 0
    function Child() {
      useEffect(() => {
        mounts += 1
      }, [])
      return <video data-testid="child" />
    }
    const { rerender } = render(
      <FullWindowLayer active={false}>
        <Child />
      </FullWindowLayer>,
    )
    const before = screen.getByTestId('child')
    rerender(
      <FullWindowLayer active>
        <Child />
      </FullWindowLayer>,
    )
    expect(screen.getByTestId('child')).toBe(before)
    expect(mounts).toBe(1)
  })

  it('active covers the window above the shell chrome', () => {
    render(
      <FullWindowLayer
        active
        data-testid="layer"
        className="relative h-40"
        style={{ width: 10 }}
      />,
    )
    const layer = screen.getByTestId('layer')
    expect(layer.className).toContain('fixed inset-0 z-50 bg-void')
    expect(layer.className).not.toContain('h-40')
    expect(layer.style.width).toBe('')
  })

  it('inactive keeps the caller placement and passes attributes through', () => {
    render(
      <FullWindowLayer
        active={false}
        data-testid="layer"
        aria-label="Player"
        className="relative h-40"
        style={{ width: 10 }}
      />,
    )
    const layer = screen.getByTestId('layer')
    expect(layer.className).toBe('relative h-40')
    expect(layer.style.width).toBe('10px')
    expect(layer.getAttribute('aria-label')).toBe('Player')
  })
})
