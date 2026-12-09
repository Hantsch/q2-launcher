// @vitest-environment jsdom
import { useRef } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Modal } from './Modal'

afterEach(() => {
  cleanup()
})

function Harness({
  onClose,
  preventClose = false,
}: {
  onClose: () => void
  preventClose?: boolean
}) {
  return (
    <Modal open title="Dialog" onClose={onClose} closeLabel="Close" preventClose={preventClose}>
      <input aria-label="first" />
      <input aria-label="second" />
    </Modal>
  )
}

function InitialFocusHarness() {
  const ref = useRef<HTMLButtonElement>(null)
  return (
    <Modal
      open
      title="Dialog"
      onClose={() => {}}
      closeLabel="Close"
      initialFocus={ref}
      footer={<button ref={ref}>Safe</button>}
    >
      <input aria-label="first" />
      <input aria-label="second" />
    </Modal>
  )
}

describe('Modal', () => {
  it('an initial-focus target takes focus over the first body control', () => {
    render(<InitialFocusHarness />)
    expect(document.activeElement).toBe(screen.getByText('Safe'))
  })

  it('a re-render with a new onClose keeps focus where it is', () => {
    const { rerender } = render(<Harness onClose={() => undefined} />)
    const second = screen.getByLabelText('second')
    second.focus()
    rerender(<Harness onClose={() => undefined} />)
    expect(document.activeElement).toBe(second)
  })

  it('Escape calls the latest onClose', () => {
    const first = vi.fn()
    const latest = vi.fn()
    const { rerender } = render(<Harness onClose={first} />)
    rerender(<Harness onClose={latest} />)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(latest).toHaveBeenCalledTimes(1)
    expect(first).not.toHaveBeenCalled()
  })

  it('a preventClose turned on after opening blocks Escape', () => {
    const onClose = vi.fn()
    const { rerender } = render(<Harness onClose={onClose} />)
    rerender(<Harness onClose={onClose} preventClose />)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).not.toHaveBeenCalled()
  })
})
