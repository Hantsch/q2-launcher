// Pure A/V sync judge for the engine lane; no I/O, no Node imports.

// Pass: |delta| <= 1 video frame per event; track lengths within 1 frame; strictly monotonic CFR
// (concept §13, docs/concepts/integrated-demo-player.md). The sync tolerance stays one 60 fps
// frame even for a 30 fps export; the track-length tolerance is one frame of the export's own fps.
// (story 307)
export const MAX_SYNC_DELTA_MS = 1000 / 60
export const PAIR_WINDOW_MS = 100
export const DEAD_TIME_MS = 50
export const MIN_REQUIRED_EVENTS = 8
export const MIN_REQUIRED_VOLUME = 0.5

const round1 = (n) => Math.round(n * 10) / 10

/**
 * @param {Array<{ timeMs: number, kind: string, entity: number, name: string, volume: number, attenuation: number, fromPov: boolean }>} events
 * @param {{ fromMs: number, toMs: number }} range
 */
export function expectedFileTimes(events, { fromMs, toMs }) {
  const inRange = events
    .filter((e) => e.timeMs >= fromMs && e.timeMs < toMs)
    .sort((a, b) => a.timeMs - b.timeMs)
  return inRange.map((e, i) => {
    const audible = (e.fromPov || e.attenuation === 0) && e.volume >= MIN_REQUIRED_VOLUME
    const masked = i > 0 && e.timeMs - inRange[i - 1].timeMs < DEAD_TIME_MS
    return { ...e, fileMs: e.timeMs - fromMs, required: audible && !masked }
  })
}

/** One-to-one, greedy by ascending |delta|; delta = detected - expected. */
export function pair(expected, onsetsMs) {
  const candidates = []
  expected.forEach((e, i) => {
    onsetsMs.forEach((onsetMs, j) => {
      const deltaMs = onsetMs - e.fileMs
      if (Math.abs(deltaMs) <= PAIR_WINDOW_MS) candidates.push({ i, j, deltaMs })
    })
  })
  candidates.sort((a, b) => Math.abs(a.deltaMs) - Math.abs(b.deltaMs))
  const usedE = new Set()
  const usedO = new Set()
  const pairs = []
  for (const c of candidates) {
    if (usedE.has(c.i) || usedO.has(c.j)) continue
    usedE.add(c.i)
    usedO.add(c.j)
    pairs.push({ expected: expected[c.i], onsetMs: onsetsMs[c.j], deltaMs: c.deltaMs })
  }
  return pairs.sort((a, b) => a.expected.fileMs - b.expected.fileMs)
}

function median(values) {
  if (values.length === 0) return null
  const s = [...values].sort((a, b) => a - b)
  const mid = s.length >> 1
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2
}

function checkCfr(timestampsUs, fps) {
  const step = Math.round(1e6 / fps)
  for (let i = 1; i < timestampsUs.length; i++) {
    const gap = timestampsUs[i] - timestampsUs[i - 1]
    if (gap <= 0 || Math.abs(gap - step) > 1) return { ok: false, firstBadIndex: i }
  }
  return { ok: true, firstBadIndex: null }
}

export function judge({
  expected,
  onsetsMs,
  audioDurationMs,
  videoDurationMs,
  videoTimestampsUs,
  fps,
  injectedOffsetMs = 0,
}) {
  const pairs = pair(expected, onsetsMs)
  const paired = new Set(pairs.map((p) => p.expected))
  const requiredPairs = pairs.filter((p) => p.expected.required)
  const unpairedRequired = expected
    .filter((e) => e.required && !paired.has(e))
    .map(({ fileMs, kind, name, attenuation, volume }) => ({
      fileMs,
      kind,
      name,
      attenuation,
      volume,
    }))
  const requiredCount = expected.filter((e) => e.required).length
  const deltas = requiredPairs.map((p) => p.deltaMs)
  const medianDeltaMs = median(deltas)
  const maxDeltaMs = deltas.length ? Math.max(...deltas.map(Math.abs)) : null
  const trackDeltaMs = Math.abs(audioDurationMs - videoDurationMs)
  const cfr = checkCfr(videoTimestampsUs, fps)

  const failures = []
  for (const p of requiredPairs) {
    if (Math.abs(p.deltaMs) > MAX_SYNC_DELTA_MS)
      failures.push(
        `${p.expected.kind} at ${round1(p.expected.fileMs)} ms is off by ${round1(p.deltaMs)} ms (limit ${round1(MAX_SYNC_DELTA_MS)} ms)`,
      )
  }
  for (const e of unpairedRequired)
    failures.push(
      `expected ${e.kind} at ${round1(e.fileMs)} ms (attenuation ${e.attenuation}) has no detected onset`,
    )
  if (trackDeltaMs > 1000 / fps)
    failures.push(
      `audio and video lengths differ by ${round1(trackDeltaMs)} ms (limit ${round1(1000 / fps)} ms)`,
    )
  if (!cfr.ok) failures.push(`video timestamps are not constant-rate at frame ${cfr.firstBadIndex}`)
  if (requiredCount < MIN_REQUIRED_EVENTS)
    failures.push(
      `too few sound events to judge (${requiredCount} of at least ${MIN_REQUIRED_EVENTS})`,
    )

  return {
    pairs,
    unpairedRequired,
    requiredCount,
    medianDeltaMs,
    maxDeltaMs,
    trackDeltaMs,
    cfr,
    injectedOffsetMs,
    failures,
    pass: failures.length === 0,
  }
}

const fmt = (n) => (n === null ? 'n/a' : `${round1(n)} ms`)

export function renderText(report) {
  const lines = [
    `pairs: ${report.pairs.length} (${report.requiredCount} required, ${report.unpairedRequired.length} unpaired)`,
    `median delta: ${fmt(report.medianDeltaMs)}, max delta: ${fmt(report.maxDeltaMs)}` +
      (report.injectedOffsetMs ? `, injected offset: ${report.injectedOffsetMs} ms` : ''),
    `track delta: ${fmt(report.trackDeltaMs)}`,
    report.cfr.ok ? 'cfr: ok' : `cfr: break at frame ${report.cfr.firstBadIndex}`,
    ...report.failures.map((f) => `fail: ${f}`),
    report.pass ? 'PASS' : 'FAIL',
  ]
  return lines.join('\n')
}
