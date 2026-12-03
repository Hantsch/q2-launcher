import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { TYPE_STEPS } from '../src/renderer/design/tokens.ts'

describe('design reference docs', () => {
  test("dialog and settings section titles use the reference's title step", () => {
    const title = TYPE_STEPS.find((s) => s.step === 'title')
    expect(title?.token).toBe('text-lg')
    expect(title?.px).toBe(18)
    for (const file of ['ui/Modal.tsx', 'settings/SettingsSection.tsx']) {
      const source = readFileSync(
        new URL(`../src/renderer/src/components/${file}`, import.meta.url),
        'utf8',
      )
      const classes = /<h2 className="([^"]+)"/.exec(source)?.[1].split(/\s+/) ?? []
      for (const cls of title.className.split(/\s+/)) expect(classes, file).toContain(cls)
      expect(classes, file).not.toContain('text-base')
    }
    const readme = readFileSync(new URL('../docs/design/README.md', import.meta.url), 'utf8')
    expect(readme).toMatch(/^\| title\s+\| `text-lg`\s+\| 18\s+\|[^\n]*dialog[^\n]*titles/m)
    expect(/^## Open questions\n\n1\. (\S+)/m.exec(readme)?.[1]).toBe('**Decided')
  })
})
