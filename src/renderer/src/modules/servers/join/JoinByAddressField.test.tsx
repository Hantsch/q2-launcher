// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import i18next from 'i18next'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { initI18n } from '../../../i18n'
import { JoinByAddressField } from './JoinByAddressField'

beforeAll(async () => {
  await initI18n('en')
})

afterEach(() => {
  cleanup()
})

function renderField(hasInstallation = true) {
  const onJoin = vi.fn()
  render(<JoinByAddressField onJoin={onJoin} hasInstallation={hasInstallation} />)
  const input = screen.getByTestId('servers-join-address-input') as HTMLInputElement
  const submit = screen.getByTestId('servers-join-address-submit') as HTMLButtonElement
  const type = (value: string): void => {
    fireEvent.change(input, { target: { value } })
  }
  return { onJoin, input, submit, type }
}

describe('JoinByAddressField', () => {
  it('a valid typed address enables Join and joins its normalized form', () => {
    const { onJoin, input, submit, type } = renderField()

    type('  Play.Example.COM:27920 ')
    expect(submit.disabled).toBe(false)
    expect(screen.queryByTestId('servers-join-address-reason')).toBeNull()

    fireEvent.click(submit)

    expect(onJoin).toHaveBeenCalledExactlyOnceWith('play.example.com:27920')
    expect(input.value).toBe('  Play.Example.COM:27920 ')
  })

  it('an address without a port joins on port 27910', () => {
    const { onJoin, submit, type } = renderField()

    type('1.2.3.4')
    fireEvent.click(submit)

    expect(onJoin).toHaveBeenCalledExactlyOnceWith('1.2.3.4:27910')
  })

  it('an unparseable address disables Join and shows why', () => {
    const { onJoin, input, submit, type } = renderField()

    type('a:b:c')
    fireEvent.click(submit)
    fireEvent.keyDown(input, { key: 'Enter' })

    expect(submit.disabled).toBe(true)
    expect(screen.getByTestId('servers-join-address-reason').textContent).toBe(
      i18next.t('servers.address.reject.too-many-colons'),
    )
    expect(onJoin).not.toHaveBeenCalled()
  })

  it('Enter in the field joins', () => {
    const { onJoin, input, type } = renderField()

    type('1.2.3.4:27911')
    fireEvent.keyDown(input, { key: 'Enter' })

    expect(onJoin).toHaveBeenCalledExactlyOnceWith('1.2.3.4:27911')
  })

  it('without an installation Join is disabled with its reason', () => {
    const { onJoin, input, submit, type } = renderField(false)

    expect(screen.getByTestId('servers-join-address-reason').textContent).toBe(
      i18next.t('servers.join.noInstallation'),
    )

    type('1.2.3.4:27910')
    fireEvent.click(submit)
    fireEvent.keyDown(input, { key: 'Enter' })

    expect(submit.disabled).toBe(true)
    expect(screen.getByTestId('servers-join-address-reason').textContent).toBe(
      i18next.t('servers.join.noInstallation'),
    )
    expect(onJoin).not.toHaveBeenCalled()
  })

  it('without an installation the missing-installation reason is shown instead of an address problem', () => {
    const { onJoin, submit, type } = renderField(false)

    type('a:b:c')
    fireEvent.click(submit)

    expect(screen.getByTestId('servers-join-address-reason').textContent).toBe(
      'Choose an active installation to join a server.',
    )
    expect(submit.disabled).toBe(true)
    expect(onJoin).not.toHaveBeenCalled()
  })

  it('an empty field disables Join without a reason', () => {
    const { onJoin, input, submit, type } = renderField()

    expect(submit.disabled).toBe(true)
    expect(screen.queryByTestId('servers-join-address-reason')).toBeNull()

    type('   ')
    fireEvent.keyDown(input, { key: 'Enter' })

    expect(submit.disabled).toBe(true)
    expect(screen.queryByTestId('servers-join-address-reason')).toBeNull()
    expect(onJoin).not.toHaveBeenCalled()
  })
})
