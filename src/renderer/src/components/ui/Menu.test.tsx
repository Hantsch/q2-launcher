// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Menu, type MenuItem } from './Menu'

afterEach(() => {
  cleanup()
})

function renderMenu(items: MenuItem[], focusOnOpen = false) {
  render(
    <Menu items={items} label="Test menu" focusOnOpen={focusOnOpen}>
      {({ toggle }) => (
        <button onClick={toggle} data-testid="trigger">
          Open
        </button>
      )}
    </Menu>,
  )
  fireEvent.click(screen.getByTestId('trigger'))
}

describe('Menu checkable items', () => {
  it('a checkable item reports its state and keeps the menu open', () => {
    const onSelect = vi.fn()
    const onPlain = vi.fn()
    renderMenu([
      { id: 'a', label: 'Show timer', checked: true, hint: 'Top left', onSelect },
      { id: 'b', label: 'Show score', checked: false, onSelect: vi.fn() },
      { id: 'c', label: 'Plain', onSelect: onPlain },
    ])

    const on = screen.getByRole('menuitemcheckbox', { name: /Show timer/ })
    expect(on.getAttribute('aria-checked')).toBe('true')
    expect(screen.getByText('Top left')).toBeTruthy()
    expect(
      screen.getByRole('menuitemcheckbox', { name: /Show score/ }).getAttribute('aria-checked'),
    ).toBe('false')

    fireEvent.click(on)
    expect(onSelect).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('menu')).toBeTruthy()

    fireEvent.click(screen.getByRole('menuitem', { name: 'Plain' }))
    expect(onPlain).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('a disabled checkable item does not select', () => {
    const onSelect = vi.fn()
    renderMenu([{ id: 'a', label: 'Locked', checked: false, disabled: true, onSelect }])
    const item = screen.getByRole('menuitemcheckbox', { name: /Locked/ }) as HTMLButtonElement
    expect(item.disabled).toBe(true)
    fireEvent.click(item)
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('the arrow keys walk checkable items too', () => {
    renderMenu(
      [
        { id: 'a', label: 'One', checked: true, onSelect: vi.fn() },
        { id: 'b', label: 'Two', onSelect: vi.fn() },
        { id: 'c', label: 'Off', checked: false, disabled: true, onSelect: vi.fn() },
        { id: 'd', label: 'Four', checked: false, onSelect: vi.fn() },
      ],
      true,
    )
    const menu = screen.getByRole('menu')
    expect(document.activeElement).toBe(screen.getByRole('menuitemcheckbox', { name: /One/ }))
    fireEvent.keyDown(menu, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(screen.getByRole('menuitem', { name: 'Two' }))
    fireEvent.keyDown(menu, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(screen.getByRole('menuitemcheckbox', { name: /Four/ }))
    fireEvent.keyDown(menu, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(screen.getByRole('menuitemcheckbox', { name: /One/ }))
  })
})

describe('Menu danger items', () => {
  it('a danger item is marked as danger and still selects', () => {
    const onSelect = vi.fn()
    renderMenu([
      { id: 'a', label: 'Delete', danger: true, onSelect },
      { id: 'b', label: 'Rename', onSelect: vi.fn() },
    ])
    const del = screen.getByRole('menuitem', { name: 'Delete' })
    expect(del.getAttribute('data-danger')).toBe('true')
    expect(screen.getByRole('menuitem', { name: 'Rename' }).hasAttribute('data-danger')).toBe(false)
    fireEvent.click(del)
    expect(onSelect).toHaveBeenCalledTimes(1)
  })
})
