// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { MODULE_MANIFESTS } from '@shared/types'
import { initI18n } from '../i18n'
import { PlannedModuleView } from './PlannedModuleView'

const assets = MODULE_MANIFESTS.find((manifest) => manifest.id === 'assets')!

beforeAll(async () => {
  await initI18n('en')
})

afterEach(cleanup)

describe('PlannedModuleView', () => {
  it('a planned module says it is coming in an empty state', () => {
    const { container } = render(<PlannedModuleView module={assets} />)
    expect(
      screen.getByRole('heading', { level: 2, name: 'Assets is coming in a later release' }),
    ).toBeTruthy()
    expect(container.querySelector('.stripes-hazard')).toBeNull()
  })

  it('the highlights sit in a panel under a section header in body text', () => {
    render(<PlannedModuleView module={assets} />)
    expect(screen.getByRole('heading', { level: 2, name: "What's coming" })).toBeTruthy()
    const items = screen.getAllByRole('listitem')
    expect(items).toHaveLength(3)
    for (const item of items) {
      const text = within(item).getByText(/\S/)
      expect(text.className).toContain('text-sm')
      expect(text.className).not.toContain('text-xs')
    }
  })
})
