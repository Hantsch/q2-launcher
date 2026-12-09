import { describe, expect, it } from 'vitest'
import { tokenizeConfigText } from './config-syntax'

describe('tokenizeConfigText - performance', () => {
  it('tokenizes a ~2000 line synthetic config well under a loose bound', () => {
    const block = [
      'set sensitivity 3',
      'set crosshair 1 // pick a crosshair',
      'bind w "+forward"',
      'bind s +back',
      'alias +drops "bind 1 drop rl; bind 2 drop rg"',
      '// a comment line',
      'unbindall',
      '+attack',
    ]
    const lines: string[] = []
    for (let i = 0; i < 250; i++) lines.push(...block)
    const text = lines.join('\r\n')

    const start = performance.now()
    tokenizeConfigText(text)
    const elapsed = performance.now() - start

    expect(elapsed).toBeLessThan(500)
  })
})
