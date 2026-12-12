// Extracts the sound cues audio.mjs mixes in from a Quake II pak into the work folder.
// Usage: node docs/showcase/tools/sfx.mjs
import { closeSync, mkdirSync, openSync, readSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { SCENE, WORK } from './config.mjs'

const WANTED = [
  'misc/menu1',
  'misc/menu2',
  'misc/menu3',
  'misc/talk',
  'weapons/noammo',
  'weapons/railgf1a',
  'items/damage',
]

const fd = openSync(SCENE.pak, 'r')
const read = (position, length) => {
  const buffer = Buffer.alloc(length)
  readSync(fd, buffer, 0, length, position)
  return buffer
}
const header = read(0, 12)
if (header.toString('latin1', 0, 4) !== 'PACK') throw new Error(`${SCENE.pak} is not a pak file`)
const directory = read(header.readInt32LE(4), header.readInt32LE(8))
const entries = new Map()
for (let offset = 0; offset < directory.length; offset += 64) {
  const end = directory.indexOf(0, offset)
  const name = directory.toString('latin1', offset, Math.min(end, offset + 56)).toLowerCase()
  entries.set(name, [directory.readInt32LE(offset + 56), directory.readInt32LE(offset + 60)])
}
const out = join(WORK, 'sfx')
mkdirSync(out, { recursive: true })
for (const name of WANTED) {
  const entry = entries.get(`sound/${name}.wav`)
  if (!entry) throw new Error(`sound/${name}.wav is not in ${SCENE.pak}`)
  writeFileSync(join(out, `${name.replace('/', '_')}.wav`), read(...entry))
  console.log(`${name}.wav`)
}
closeSync(fd)
