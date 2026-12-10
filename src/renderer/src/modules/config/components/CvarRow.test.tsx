// @vitest-environment jsdom
import { fireEvent } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { findCvar } from '@shared/config/catalog/cvar-catalog'
import { renderWithProviders } from '../test/render'
import { CvarRow } from './CvarRow'

describe('CvarRow', () => {
  it('editing the value reports the new cvar value', () => {
    const def = findCvar('name')!
    const onChange = vi.fn()
    const { getByRole } = renderWithProviders(
      <CvarRow def={def} engine={null} value="player" edited={false} onChange={onChange} />,
    )
    fireEvent.change(getByRole('textbox'), { target: { value: 'ranger' } })
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith('ranger')
  })

  it('a slider cvar renders one slider control and no separate value readout', () => {
    const def = findCvar('fov')!
    const { container, getAllByRole } = renderWithProviders(
      <CvarRow def={def} engine="r1q2" value="110" edited={false} onChange={vi.fn()} />,
    )
    expect(container.querySelectorAll('input[type="range"]')).toHaveLength(1)
    expect(getAllByRole('spinbutton')).toHaveLength(1)
    expect(container.querySelector('[data-selectable]')).toBeNull()
  })

  it('a changed cvar names its default and range beside the cvar name', () => {
    const def = findCvar('fov')!
    const { getByText } = renderWithProviders(
      <CvarRow def={def} engine="r1q2" value="110" edited={false} onChange={vi.fn()} />,
    )
    const meta = getByText(/90 · 60–140/)
    expect(meta.previousElementSibling?.textContent).toBe('fov')
  })
})
