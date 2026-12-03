// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { PageHeader } from './PageHeader'

afterEach(() => {
  cleanup()
})

describe('PageHeader', () => {
  it("renders the title as the page's h1 with its status line and actions", () => {
    render(
      <PageHeader title="Library" subtitle="13 installations" actions={<button>Add</button>} />,
    )
    expect(screen.getByRole('heading', { level: 1, name: 'Library' })).toBeTruthy()
    expect(screen.getByText('13 installations')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Add' })).toBeTruthy()
    expect(screen.getByTestId('page-header').contains(screen.getByText('13 installations'))).toBe(
      true,
    )
  })

  it('the strip form draws the bottom border', () => {
    const { rerender } = render(<PageHeader title="Servers" />)
    expect(screen.getByTestId('page-header').className).not.toContain('border-b')
    rerender(<PageHeader title="Servers" strip />)
    expect(screen.getByTestId('page-header').className).toContain('border-b border-line')
  })
})
