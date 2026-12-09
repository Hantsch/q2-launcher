import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'

const { guardedSeqCount } = createRequire(import.meta.url)('./stub-control-seqs.cjs')

const POLL = 'echo POS $cl_demopos FS $vid_fullscreen P $cl_paused'
const guard = (n) =>
  `if $q2l_seq < ${n} then "exec q2l_cmd_${n}.cfg; set q2l_seq ${n}; echo ACK ${n}"`

describe('guardedSeqCount', () => {
  it('a control file holding three unacknowledged seqs counts three, one holding one counts one', () => {
    expect(guardedSeqCount([POLL, guard(4), guard(5), guard(6), ''].join('\r\n'))).toBe(3)
    expect(guardedSeqCount([POLL, guard(7), ''].join('\n'))).toBe(1)
  })

  it('an empty control file, or one with only the poll, counts zero', () => {
    expect(guardedSeqCount('')).toBe(0)
    expect(guardedSeqCount(`${POLL}\n`)).toBe(0)
  })
})
