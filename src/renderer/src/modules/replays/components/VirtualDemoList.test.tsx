// @vitest-environment jsdom
import { createElement } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { DemoRow as DemoRowData } from '@shared/modules/replays'
import { DEMO_ROW_HEIGHT } from '../list-grid'
import { VirtualDemoList, type DemoListItem } from './VirtualDemoList'

const rowRenders = vi.hoisted(() => vi.fn())

vi.mock('./DemoListHeader', () => ({ DemoListHeader: () => null }))
vi.mock('./DemoRow', () => ({
  DemoRow: ({ row }: { row: DemoRowData }) => {
    rowRenders(row.id)
    return createElement('div', null, [
      createElement('input', {
        key: 'box',
        type: 'checkbox',
        'data-testid': 'replays-row-select',
        'aria-label': row.id,
      }),
      createElement('input', { key: 'text', type: 'text', 'data-testid': 'other-field' }),
    ])
  },
}))

afterEach(() => {
  cleanup()
  rowRenders.mockClear()
})

const items: DemoListItem[] = ['a', 'b'].map((id) => ({
  kind: 'demo',
  row: { id } as unknown as DemoRowData,
}))

function renderList(selectedIds: string[]) {
  const onSelectAll = vi.fn()
  const onClearSelection = vi.fn()
  render(
    createElement(VirtualDemoList, {
      items,
      onOpenFolder: vi.fn(),
      onRenameFolder: vi.fn(),
      onDemoMenu: vi.fn(),
      onFolderMenu: vi.fn(),
      selectedIds,
      onSelect: vi.fn(),
      onToggle: vi.fn(),
      onRange: vi.fn(),
      onSelectAll,
      onClearSelection,
      sort: null,
      onSort: vi.fn(),
    }),
  )
  return { onSelectAll, onClearSelection }
}

describe('VirtualDemoList keyboard', () => {
  it('Ctrl+A and Escape still work while a row checkbox has focus', () => {
    const { onSelectAll, onClearSelection } = renderList(['a'])
    const box = screen.getAllByTestId('replays-row-select')[0]!
    fireEvent.keyDown(box, { key: 'a', ctrlKey: true })
    fireEvent.keyDown(box, { key: 'Escape' })
    expect(onSelectAll).toHaveBeenCalledWith(['a', 'b'])
    expect(onClearSelection).toHaveBeenCalledTimes(1)
  })

  it('leaves Ctrl+A and Escape to a text field inside a row', () => {
    const { onSelectAll, onClearSelection } = renderList(['a'])
    const field = screen.getAllByTestId('other-field')[0]!
    fireEvent.keyDown(field, { key: 'a', ctrlKey: true })
    fireEvent.keyDown(field, { key: 'Escape' })
    expect(onSelectAll).not.toHaveBeenCalled()
    expect(onClearSelection).not.toHaveBeenCalled()
  })

  it('Escape reaches the clear path with nothing selected so a shown outcome can be dismissed', () => {
    const { onClearSelection } = renderList([])
    fireEvent.keyDown(screen.getByTestId('replays-demo-scroll'), { key: 'Escape' })
    expect(onClearSelection).toHaveBeenCalledTimes(1)
  })
})

describe('VirtualDemoList windowing', () => {
  const many: DemoListItem[] = Array.from({ length: 100 }, (_, index) => ({
    kind: 'demo',
    row: { id: `d${index}` } as unknown as DemoRowData,
  }))

  function scrollTo(top: number): void {
    const scroller = screen.getByTestId('replays-demo-scroll')
    scroller.scrollTop = top
    fireEvent.scroll(scroller)
  }

  it('re-renders no row while scrolling stays inside one row height, and moves the window across a row boundary', () => {
    render(
      createElement(VirtualDemoList, {
        items: many,
        onOpenFolder: vi.fn(),
        onRenameFolder: vi.fn(),
        onDemoMenu: vi.fn(),
        onFolderMenu: vi.fn(),
        selectedIds: [],
        onSelect: vi.fn(),
        onToggle: vi.fn(),
        onRange: vi.fn(),
        onSelectAll: vi.fn(),
        onClearSelection: vi.fn(),
        sort: null,
        onSort: vi.fn(),
        overscan: 2,
        initialViewportHeight: DEMO_ROW_HEIGHT * 5,
      }),
    )
    const rendersAfterMount = rowRenders.mock.calls.length
    const mountedBefore = screen.getAllByRole('listitem').length

    scrollTo(1)
    scrollTo(DEMO_ROW_HEIGHT - 1)
    scrollTo(DEMO_ROW_HEIGHT / 2)
    expect(rowRenders.mock.calls.length).toBe(rendersAfterMount)

    scrollTo(DEMO_ROW_HEIGHT * 10)
    expect(rowRenders.mock.calls.length).toBeGreaterThan(rendersAfterMount)
    const items = screen.getAllByRole('listitem')
    expect(items).toHaveLength(mountedBefore + 2)
    expect(items[0]?.getAttribute('aria-posinset')).toBe('9')
  })
})
