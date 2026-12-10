import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, relative, resolve } from 'node:path'

const DEFAULT_FILE = '.test-margin/unit.txt'

/**
 * Writes every test over the threshold, slowest first, so a run's margin to the hang detector
 * is visible without anyone reading the console. Reporting is advisory: it never throws and
 * never changes the exit code.
 */
export default class MarginReporter {
  constructor({ file = DEFAULT_FILE, thresholdMs = 20_000 } = {}) {
    this.file = file
    this.thresholdMs = thresholdMs
    this.root = process.cwd()
  }

  onInit(vitest) {
    this.root = vitest?.config?.root ?? this.root
  }

  onTestRunEnd(testModules) {
    try {
      const target = isAbsolute(this.file) ? this.file : resolve(this.root, this.file)
      const slow = []
      for (const mod of testModules) {
        const rel = relative(this.root, mod.moduleId).split('\\').join('/')
        for (const test of mod.children.allTests()) {
          const ms = test.diagnostic()?.duration
          if (typeof ms === 'number' && ms > this.thresholdMs) {
            slow.push({ ms, line: `${Math.round(ms)} ms  ${rel} › ${test.fullName}` })
          }
        }
      }
      slow.sort((a, b) => b.ms - a.ms)
      const header = `${new Date().toISOString()}  ${slow.length} tests over ${this.thresholdMs} ms  ${testModules.length} files`
      mkdirSync(dirname(target), { recursive: true })
      writeFileSync(target, [header, ...slow.map((s) => s.line)].join('\n') + '\n')
      if (slow.length > 0) {
        const shown = relative(this.root, target).split('\\').join('/')
        console.log(`margin: ${slow.length} tests over ${this.thresholdMs / 1000} s — ${shown}`)
      }
    } catch {
      // advisory output only
    }
  }
}
