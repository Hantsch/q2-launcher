// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { initI18n } from '../../i18n'
import { Field, Input, Select, Slider, TextArea, type ControlSize } from './controls'

beforeAll(async () => {
  await initI18n('en')
})

afterEach(() => {
  cleanup()
})

function Harness() {
  const [text, setText] = useState('hello')
  return (
    <TextArea aria-label="Notes" value={text} onChange={(event) => setText(event.target.value)} />
  )
}

describe('TextArea', () => {
  it('forwards value and onChange', () => {
    render(<Harness />)
    const area = screen.getByLabelText('Notes') as HTMLTextAreaElement
    expect(area.value).toBe('hello')
    fireEvent.change(area, { target: { value: 'changed' } })
    expect(area.value).toBe('changed')
  })
})

describe('Field', () => {
  it('a hidden label still names its control and is visually hidden', () => {
    render(
      <Field label="Join by address" hideLabel>
        <Input size="sm" />
      </Field>,
    )

    const input = screen.getByLabelText('Join by address')
    expect(input.tagName).toBe('INPUT')
    expect(screen.getByText('Join by address').className).toContain('sr-only')
  })
})

const HEIGHT: Record<ControlSize, string> = { xs: 'h-6', sm: 'h-7', md: 'h-9', lg: 'h-11' }

describe('Select and Input sizes', () => {
  it.each(Object.keys(HEIGHT) as ControlSize[])(
    'each Select and Input size renders exactly one height class (%s)',
    (size) => {
      render(
        <>
          <Select aria-label="s" size={size} options={[{ value: 'a', label: 'A' }]} />
          <Input aria-label="i" size={size} />
        </>,
      )
      for (const el of [screen.getByLabelText('s'), screen.getByLabelText('i')]) {
        const heights = el.className.split(/\s+/).filter((c) => /^h-/.test(c))
        expect(heights).toEqual([HEIGHT[size]])
      }
    },
  )
})

describe('Slider', () => {
  it('the slider and its number field report the same value', () => {
    const seen: string[] = []
    function Host() {
      const [value, setValue] = useState('5')
      return (
        <Slider
          min={0}
          max={10}
          value={value}
          aria-labelledby="lbl"
          onChange={(next) => {
            seen.push(next)
            setValue(next)
          }}
        />
      )
    }
    render(<Host />)
    const range = document.querySelector('input[type="range"]') as HTMLInputElement
    const number = screen.getByLabelText('Current value') as HTMLInputElement
    expect([range.value, number.value]).toEqual(['5', '5'])

    fireEvent.change(range, { target: { value: '7' } })
    expect([range.value, number.value]).toEqual(['7', '7'])

    fireEvent.change(number, { target: { value: '3' } })
    expect([range.value, number.value]).toEqual(['3', '3'])
    expect(seen).toEqual(['7', '3'])
  })
})
