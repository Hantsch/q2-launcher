// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { Input, Select, TextArea, type ControlSize } from './controls'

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
