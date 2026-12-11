// Copies the frame shown at each given second of a take to out/<take>-at-<t>.jpg.
// Usage: node docs/showcase/tools/frame-at.mjs <takeName> <seconds…>
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { WORK } from './config.mjs'

const [take, ...times] = process.argv.slice(2)
const { frames } = JSON.parse(readFileSync(join(WORK, 'takes', take, 'frames.json'), 'utf8'))
mkdirSync(join(WORK, 'out'), { recursive: true })
for (const time of times.map(Number)) {
  const frame = frames.filter((f) => f.t <= time).at(-1) ?? frames[0]
  copyFileSync(join(WORK, 'takes', take, frame.file), join(WORK, 'out', `${take}-at-${time}.jpg`))
}
