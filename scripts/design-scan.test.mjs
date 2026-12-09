import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import {
  ALLOW,
  metrics,
  parseAddedLines,
  scanText,
  stripComments,
  surfaceFiles,
} from './design-scan.mjs'

const MODULE = 'src/renderer/src/modules/demo/DemoView.tsx'
const KIT = 'src/renderer/src/components/ui/Thing.tsx'

const rules = (path, text) => scanText(path, text).hits.map((h) => `${h.line} ${h.rule}`)

describe('design-scan', () => {
  test('stripComments blanks comments but keeps strings, URLs and line numbers', () => {
    const text = "const a = 'http://x' // #ff0000\n/* rgb(1 2 3)\n */ const b = 1"
    const out = stripComments(text, 'ts')
    expect(out).toContain("'http://x'")
    expect(out).not.toContain('#ff0000')
    expect(out).not.toContain('rgb(')
    expect(out.split('\n')).toHaveLength(3)
  })

  test('token rules: colour literals, palette classes, off-scale sizes, radii, shadows, motion, layers', () => {
    const text = [
      '<div className="bg-[#ff8a1f]" />',
      '<div className="text-slate-500" />',
      '<div className="shadow-[0_1px_0_rgb(255_255_255/0.3)_inset]" />',
      '<p className="text-base" />',
      '<p className="text-sm text-xs text-2xs text-lg text-2xl" />',
      '<p className="rounded-lg" />',
      '<p className="rounded-sm rounded-md rounded-full" />',
      '<p className="tracking-[0.06em] w-[92rem]" />',
      '<p className="duration-150 z-[70]" />',
      '<p className="duration-[--dur-fast] z-50 bg-flame-500 text-ink" />',
    ].join('\n')
    expect(rules(MODULE, text)).toEqual([
      '1 DS-T1',
      '2 DS-T1',
      '3 DS-T1',
      '3 DS-T7',
      '4 DS-T2',
      '6 DS-T6',
      '8 DS-T4',
      '8 DS-T5',
      '9 DS-T8',
      '9 DS-T10',
    ])
  })

  test('style sheets: literals outside the token block are hits, the @theme block is not', () => {
    const tokens = '@theme {\n  --color-x: #123456;\n}\n.a { color: #123456; font-size: 13px; }'
    expect(rules('src/renderer/src/styles/index.css', tokens)).toEqual(['4 DS-T1', '4 DS-T2'])
    const sheet =
      '.a {\n  font-size: var(--text-sm);\n  transition: opacity 200ms;\n  z-index: 7;\n}'
    expect(rules('src/renderer/src/styles/x.css', sheet)).toEqual(['3 DS-T8', '4 DS-T10'])
  })

  test('component rules apply outside the kit only', () => {
    const text = [
      '<button className="x">',
      '<input type="text" />',
      '<h1 className="font-display">',
      '<table>',
      '{createPortal(menu, document.body)}',
      'window.confirm("sure?")',
      '<p className="whitespace-pre-wrap" />',
    ].join('\n')
    expect(rules(MODULE, text)).toEqual([
      '1 DS-C1',
      '2 DS-C2',
      '3 DS-C6',
      '4 DS-C7',
      '5 DS-C4',
      '6 DS-C3',
      '7 DS-C10',
    ])
    expect(rules(KIT, text)).toEqual(['6 DS-C3', '7 DS-C10'])
  })

  test('a call to an own function named confirm is not a browser dialog', () => {
    expect(rules(MODULE, 'function confirm() {}\nconfirm()')).toEqual([])
  })

  test('a kit control with its own look is a hit, layout classes are not', () => {
    const text = [
      '<Button variant="primary" className="ml-auto shrink-0">{label}</Button>',
      '<Select',
      '  options={options}',
      '  className={cn("h-7 text-xs", wide && "w-40")}',
      '/>',
    ].join('\n')
    expect(rules(MODULE, text)).toEqual(['2 DS-C1'])
  })

  test('a height override on a kit control is the hit even after another look class', () => {
    const text = '<Select className="w-44 text-xs h-6" />'
    const hit = scanText(MODULE, text).hits.find((h) => h.rule === 'DS-C1')
    expect(hit?.message).toContain('h-6')
  })

  test('voice: literal JSX text and wording rules in locale files', () => {
    expect(rules(MODULE, '<span>Save changes</span>\n<span>{t("a.b")}</span>')).toEqual(['1 DS-V1'])
    const locale = [
      '{',
      '  "a": "Please wait",',
      '  "b": "We saved it",',
      '  "c": "Loading...",',
      '  "action.ok": "OK",',
      '  "status.ok": "OK",',
      '  "d": "Saved to your folder."',
      '}',
    ].join('\n')
    expect(rules('src/renderer/src/i18n/locales/en.shell.json', locale)).toEqual([
      '2 DS-V2',
      '3 DS-V2',
      '4 DS-V2',
      '5 DS-V2',
    ])
  })

  test('allowlisted hits stay quiet: the keycap step in its one owner', () => {
    const owner = 'src/renderer/src/modules/config/OverviewKeyboardPanel.tsx'
    expect(rules(owner, '<span className="text-keycap" />')).toEqual([])
    expect(rules(MODULE, '<span className="text-keycap" />')).toEqual(['1 DS-T2'])
  })

  test('parseAddedLines reads the new-side line numbers of a zero-context diff', () => {
    const diff = [
      'diff --git a/x.tsx b/x.tsx',
      '--- a/x.tsx',
      '+++ b/x.tsx',
      '@@ -3,0 +4,2 @@',
      '+a',
      '+b',
      '@@ -10 +12 @@',
      '-c',
      '+d',
    ].join('\n')
    expect([...parseAddedLines(diff).get('x.tsx')]).toEqual([4, 5, 12])
  })

  test('metrics count hits per rule and the values in use', () => {
    const results = [scanText(MODULE, '<p className="text-sm text-base rounded-lg" />\n<button />')]
    const m = metrics(results)
    expect(m.hits).toBe(3)
    expect(m.byRule['DS-T2']).toEqual({ hits: 1, files: 1 })
    expect(m.fontSizes).toEqual({ sm: 1, base: 1 })
    expect(m.rawButtons).toBe(1)
  })

  test('the renderer has no hand-built page header', () => {
    const hits = surfaceFiles().flatMap((f) =>
      scanText(f, readFileSync(f, 'utf8'))
        .hits.filter((h) => h.rule === 'DS-C6')
        .map((h) => `${f}:${h.line}`),
    )
    expect(hits).toEqual([])
  })

  test('the choice dialogs carry no raw button', () => {
    const files = [
      'src/renderer/src/components/installations/RemoveInstallationDialog.tsx',
      'src/renderer/src/components/installations/SetInstallationIconDialog.tsx',
      'src/renderer/src/modules/downloads/bootstrap/EngineStep.tsx',
      'src/renderer/src/modules/downloads/bootstrap/GameDataStep.tsx',
      'src/renderer/src/modules/downloads/bootstrap/TargetStep.tsx',
      'src/renderer/src/modules/downloads/retail/RetailUpgradeDialog.tsx',
    ]
    const hits = files.flatMap((f) =>
      scanText(f, readFileSync(f, 'utf8'))
        .hits.filter((h) => h.rule === 'DS-C1')
        .map((h) => `${f}:${h.line} ${h.message}`),
    )
    expect(hits).toEqual([])
  })

  test('no kit control in the renderer overrides its height', () => {
    const hits = surfaceFiles().flatMap((f) =>
      scanText(f, readFileSync(f, 'utf8'))
        .hits.filter(
          (h) => h.rule === 'DS-C1' && /own look on <\w+>: (?:[\w-]+:)*!?(min-)?h-/.test(h.message),
        )
        .map((h) => `${f}:${h.line} ${h.message}`),
    )
    expect(hits).toEqual([])
  })

  test('the surface is the renderer sources, style sheets and English locales, no tests', () => {
    const files = surfaceFiles()
    expect(files.length).toBeGreaterThan(100)
    expect(files).toContain('src/renderer/src/styles/index.css')
    expect(files).toContain('src/renderer/src/i18n/locales/en.shell.json')
    expect(files.some((f) => /\.test\.tsx?$/.test(f))).toBe(false)
  })

  test('the renderer surface has no colour, type, letter-spacing, radius or shadow hits', () => {
    const tokenRules = ['DS-T1', 'DS-T2', 'DS-T4', 'DS-T6', 'DS-T7']
    const list = surfaceFiles().flatMap((f) =>
      scanText(f, readFileSync(f, 'utf8'))
        .hits.filter((h) => tokenRules.includes(h.rule))
        .map((h) => `${f}:${h.line} ${h.rule}`),
    )
    expect(list).toEqual([])
  })

  test('only the keycap step and the wordmark are allowed off the token scale', () => {
    const tokenRules = ['DS-T1', 'DS-T2', 'DS-T4', 'DS-T6', 'DS-T7']
    const allowed = ALLOW.filter((a) => tokenRules.includes(a.rule)).map(
      (a) => `${a.rule} ${a.path.split('/').pop()} ${a.match}`,
    )
    expect(allowed.sort()).toEqual(
      [
        'DS-T2 OverviewKeyboardPanel.tsx /text-keycap/',
        'DS-T2 TitleBar.tsx /text-(xl|display|lg)\\b/',
        'DS-T2 BootSplash.tsx /text-display-sm/',
        'DS-T4  /tracking-\\[0\\.(18|3|38)em\\]/',
      ].sort(),
    )
  })
})
