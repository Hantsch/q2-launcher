// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_DEMO_SHORTCUTS } from '@shared/replays/demo-shortcuts'

vi.hoisted(() => {
  ;(globalThis as unknown as { q2: unknown }).q2 = { invoke: vi.fn(), on: vi.fn(() => () => {}) }
})

import { useDemoShortcutsStore } from '../demo-shortcuts-store'
import { useDemoShortcuts, type DemoShortcutHandlers } from './useDemoShortcuts'

function Harness({ handlers }: { handlers: DemoShortcutHandlers }) {
  useDemoShortcuts(handlers, true)
  return (
    <>
      <input aria-label="field" />
      <textarea aria-label="area" />
      <div aria-label="editable" contentEditable suppressContentEditableWarning />
      <div role="slider" aria-label="bar" aria-valuenow={0} tabIndex={0} />
      <input type="range" aria-label="range" />
      <button onKeyDown={(e) => e.preventDefault()}>handled</button>
      <button>plain</button>
    </>
  )
}

beforeEach(() => {
  useDemoShortcutsStore.setState({ map: DEFAULT_DEMO_SHORTCUTS, loaded: true, error: null })
})
afterEach(cleanup)

describe('useDemoShortcuts', () => {
  it('a key runs its action', () => {
    const cinema = vi.fn()
    render(<Harness handlers={{ cinema }} />)
    const press = fireEvent.keyDown(screen.getByText('plain'), { key: 'c', shiftKey: true })
    expect(cinema).toHaveBeenCalledWith({ shiftKey: true })
    expect(press).toBe(false)
  })

  it('a changed key runs at once and the old key no longer does', () => {
    const cinema = vi.fn()
    render(<Harness handlers={{ cinema }} />)
    useDemoShortcutsStore.setState({ map: { ...DEFAULT_DEMO_SHORTCUTS, cinema: 'V' } })
    fireEvent.keyDown(document.body, { key: 'c' })
    expect(cinema).not.toHaveBeenCalled()
    fireEvent.keyDown(document.body, { key: 'v' })
    expect(cinema).toHaveBeenCalledTimes(1)
  })

  it('no shortcut fires while typing in a text field', () => {
    const cinema = vi.fn()
    render(<Harness handlers={{ cinema }} />)
    for (const label of ['field', 'area']) {
      fireEvent.keyDown(screen.getByLabelText(label), { key: 'c' })
    }
    const editable = screen.getByLabelText('editable')
    Object.defineProperty(editable, 'isContentEditable', { value: true })
    fireEvent.keyDown(editable, { key: 'c' })
    expect(cinema).not.toHaveBeenCalled()
  })

  it('a slider keeps its own arrow keys but not the other shortcuts', () => {
    const cinema = vi.fn()
    const seekBack = vi.fn()
    render(<Harness handlers={{ cinema, seekBack }} />)
    for (const label of ['bar', 'range']) {
      const slider = screen.getByLabelText(label)
      fireEvent.keyDown(slider, { key: 'ArrowLeft' })
      expect(seekBack).not.toHaveBeenCalled()
      fireEvent.keyDown(slider, { key: 'c' })
    }
    expect(cinema).toHaveBeenCalledTimes(2)
  })

  it('a key the focused control already handled fires nothing', () => {
    const togglePause = vi.fn()
    render(<Harness handlers={{ togglePause }} />)
    fireEvent.keyDown(screen.getByText('handled'), { key: ' ' })
    expect(togglePause).not.toHaveBeenCalled()
    fireEvent.keyDown(screen.getByText('plain'), { key: ' ' })
    expect(togglePause).toHaveBeenCalledTimes(1)
  })
})
