// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ChoiceCard, ChoiceCardGroup } from './ChoiceCard'

afterEach(() => {
  cleanup()
})

describe('ChoiceCard', () => {
  it('a choice card is a radio named by its title, with its description inside the card', () => {
    const onChange = vi.fn()
    function Harness() {
      const [value, setValue] = useState('a')
      return (
        <ChoiceCardGroup
          name="g"
          value={value}
          onChange={(v) => {
            onChange(v)
            setValue(v)
          }}
          label="Kind"
        >
          <ChoiceCard value="a" title="Alpha" description="First one" testId="card-a" />
          <ChoiceCard value="b" title="Beta" description="Second one" testId="card-b" />
        </ChoiceCardGroup>
      )
    }
    render(<Harness />)
    expect(screen.getByRole('radiogroup', { name: 'Kind' })).toBeTruthy()
    const alpha = screen.getByRole('radio', { name: 'Alpha' }) as HTMLInputElement
    const beta = screen.getByRole('radio', { name: 'Beta' }) as HTMLInputElement
    expect(alpha.name).toBe('g')
    expect(beta.name).toBe(alpha.name)
    expect(beta.checked).toBe(false)
    expect(screen.getByTestId('card-b').contains(screen.getByText('Second one'))).toBe(true)
    expect(screen.getByTestId('card-b').tagName).toBe('LABEL')
    fireEvent.click(screen.getByTestId('card-b'))
    expect(onChange).toHaveBeenCalledWith('b')
    expect(beta.checked).toBe(true)
    expect(alpha.checked).toBe(false)
  })

  it('a tile card shows only its media and is named by its title', () => {
    render(
      <ChoiceCardGroup name="g" value="" onChange={vi.fn()} label="Icons">
        <ChoiceCard
          tile
          value="i1"
          title="Icon one"
          testId="tile"
          media={<span data-testid="media" />}
        />
      </ChoiceCardGroup>,
    )
    expect(screen.getByRole('radio', { name: 'Icon one' })).toBeTruthy()
    expect(screen.getByTestId('tile').contains(screen.getByTestId('media'))).toBe(true)
    expect(screen.getByTestId('tile').textContent).toBe('Icon one')
  })

  it('a disabled card shows its reason inside the card and cannot be chosen', () => {
    const onChange = vi.fn()
    render(
      <ChoiceCardGroup name="g" value="a" onChange={onChange} label="Kind">
        <ChoiceCard value="a" title="Alpha" />
        <ChoiceCard value="b" title="Beta" disabled disabledReason="Not here" testId="card-b" />
      </ChoiceCardGroup>,
    )
    expect(screen.getByTestId('card-b').contains(screen.getByTestId('card-b-reason'))).toBe(true)
    expect(screen.getByTestId('card-b-reason').textContent).toBe('Not here')
    const beta = screen.getByRole('radio', { name: 'Beta' }) as HTMLInputElement
    expect(beta.disabled).toBe(true)
    fireEvent.click(screen.getByTestId('card-b'))
    expect(onChange).not.toHaveBeenCalled()
  })
})
