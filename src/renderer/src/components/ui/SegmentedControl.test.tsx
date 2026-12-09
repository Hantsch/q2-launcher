// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SegmentedControl } from './SegmentedControl'

afterEach(() => {
  cleanup()
})

const OPTIONS = [
  { value: 'a', label: 'Alpha', testId: 'seg-a' },
  { value: 'b', label: 'Beta' },
] as const

describe('SegmentedControl', () => {
  it('the chosen option is pressed and a click reports the other value', () => {
    const onChange = vi.fn()
    render(<SegmentedControl label="Pick" options={OPTIONS} value="a" onChange={onChange} />)
    expect(screen.getByRole('group', { name: 'Pick' })).toBeTruthy()
    expect(screen.getByTestId('seg-a').getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByText('Beta').getAttribute('aria-pressed')).toBe('false')

    fireEvent.click(screen.getByText('Beta'))
    expect(onChange).toHaveBeenCalledWith('b')
  })

  it('a disabled control reports nothing', () => {
    const onChange = vi.fn()
    render(
      <SegmentedControl label="Pick" options={OPTIONS} value="a" onChange={onChange} disabled />,
    )
    fireEvent.click(screen.getByText('Beta'))
    expect(onChange).not.toHaveBeenCalled()
  })

  it('the chosen option is tinted, never flame-filled', () => {
    render(<SegmentedControl label="Pick" options={OPTIONS} value="a" onChange={vi.fn()} />)
    const chosen = screen.getByTestId('seg-a').className
    const other = screen.getByText('Beta').className
    expect(chosen).toContain('bg-flame-900/30')
    expect(chosen).toContain('text-flame-200')
    expect(chosen).not.toContain('bg-flame-500')
    expect(other).not.toContain('bg-flame-900/30')
    expect(other).not.toContain('text-flame-200')
    expect(other).not.toContain('bg-flame-500')
  })

  it('only the chosen option shows its check mark', () => {
    render(<SegmentedControl label="Pick" options={OPTIONS} value="a" onChange={vi.fn()} />)
    const chosen = screen.getByTestId('seg-a')
    const other = screen.getByText('Beta')
    expect(chosen.querySelector('svg')?.getAttribute('class')).not.toContain('invisible')
    expect(other.querySelector('svg')?.getAttribute('class')).toContain('invisible')
    expect(chosen.getAttribute('aria-pressed')).toBe('true')
    expect(other.getAttribute('aria-pressed')).toBe('false')
  })
})
