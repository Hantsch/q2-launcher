import { PAK_ENTRY_BYTES, PAK_NAME_BYTES } from '../main/lib/pak-directory'

/** A pak of header + directory only: entry data is never read, so every entry may point at offset 12. */
export function pakWith(names: string[]): Buffer {
  const header = Buffer.alloc(12)
  const directory = Buffer.alloc(names.length * PAK_ENTRY_BYTES)
  names.forEach((name, i) => {
    directory.write(name, i * PAK_ENTRY_BYTES, PAK_NAME_BYTES, 'latin1')
    directory.writeInt32LE(12, i * PAK_ENTRY_BYTES + PAK_NAME_BYTES)
  })
  header.write('PACK', 0, 'latin1')
  header.writeInt32LE(12, 4)
  header.writeInt32LE(directory.length, 8)
  return Buffer.concat([header, directory])
}
