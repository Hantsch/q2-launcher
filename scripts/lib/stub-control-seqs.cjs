// Pure helper for the stub engine (`stub-engine.cjs`, which the fixture copies next to it). The
// launcher's control file holds one monotone guard line per unacknowledged seq
// (`if $q2l_seq < N then "exec q2l_cmd_N.cfg; set q2l_seq N; echo ACK N"`, built by
// `buildControlFile` in `src/main/modules/replays/playback-channel/protocol.ts`), so the number of
// guard lines in one read is how many commands were in flight at that read.
'use strict'

const GUARD_LINE = /^\s*if\s+\$q2l_seq\s+<\s+\d+\s/

/** The number of `if $q2l_seq < N` guard lines in a control file's text. */
function guardedSeqCount(controlFileText) {
  return controlFileText.split(/\r?\n/).filter((line) => GUARD_LINE.test(line)).length
}

module.exports = { guardedSeqCount }
