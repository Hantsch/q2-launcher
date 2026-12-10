// Pure budget logic for `npm run engine:budget`; no I/O. (story 298)

export const TIME_METRICS = ['startupMs', 'firstFrameMs', 'meanFrameMs', 'step1080pMs']

export const BASELINE_COMMAND = 'npm run engine:budget -- --baseline'
export const PIN_COMMAND = 'npm run engine:budget -- --pin'

// Pinned limits leave a quarter of headroom over the measurement they were pinned from.
const HEADROOM = 1.25
// Size limits are rounded up to 0.1 MB in decimal megabytes (1 MB = 1 000 000 bytes), so a limit
// reads the same in bytes as it does in a size column.
const SIZE_STEP_BYTES = 100_000

const isPositive = (value) => typeof value === 'number' && Number.isFinite(value) && value > 0

export function assertMeasured(measured) {
  for (const metric of ['wasmGzipBytes', ...TIME_METRICS])
    if (!isPositive(measured?.[metric]))
      throw new TypeError(`measured ${metric} is not a positive number: ${measured?.[metric]}`)
}

/**
 * Every way the measurement fails its budgets: `overrun` (value over limit), `unmeasured` (the
 * budget has no number yet), `missing-baseline` and `renderer-mismatch`. An unset budget value is
 * an error, never a skipped check. Empty means within budget.
 */
export function checkBudget(measured, baseline, budgets) {
  assertMeasured(measured)
  const problems = []
  const unmeasured = (metric, field) =>
    problems.push({
      kind: 'unmeasured',
      metric,
      message: `${metric}: budget ${field} is unmeasured - pin it with ${PIN_COMMAND}`,
    })

  const sizeMax = budgets?.size?.wasmGzipBytes?.max
  if (!isPositive(sizeMax)) unmeasured('wasmGzipBytes', 'max')
  else if (measured.wasmGzipBytes > sizeMax)
    problems.push({
      kind: 'overrun',
      metric: 'wasmGzipBytes',
      value: measured.wasmGzipBytes,
      limit: sizeMax,
      message: `wasmGzipBytes: ${measured.wasmGzipBytes} > ${sizeMax} (absolute)`,
    })

  if (!baseline) {
    problems.push({
      kind: 'missing-baseline',
      message: `no baseline to compare the times against - record one with ${BASELINE_COMMAND}`,
    })
  } else if (baseline.renderer && measured.renderer && baseline.renderer !== measured.renderer) {
    // Times from different renderers differ by orders of magnitude; a factor between them is noise.
    problems.push({
      kind: 'renderer-mismatch',
      message: `baseline was measured with --renderer=${baseline.renderer}, this run with --renderer=${measured.renderer} - record a matching one with ${BASELINE_COMMAND}`,
    })
  }

  for (const metric of TIME_METRICS) {
    const factor = budgets?.time?.[metric]?.maxFactor
    if (!isPositive(factor)) {
      unmeasured(metric, 'maxFactor')
      continue
    }
    if (!baseline || problems.some((p) => p.kind === 'renderer-mismatch')) continue
    if (!isPositive(baseline[metric])) {
      problems.push({
        kind: 'missing-baseline',
        metric,
        message: `${metric}: the baseline has no value - record one with ${BASELINE_COMMAND}`,
      })
      continue
    }
    const limit = baseline[metric] * factor
    if (measured[metric] > limit)
      problems.push({
        kind: 'overrun',
        metric,
        value: measured[metric],
        limit,
        message: `${metric}: ${measured[metric]} > ${round2(limit)} (baseline ${baseline[metric]} x ${factor})`,
      })
  }
  return problems
}

const round2 = (n) => Math.round(n * 100) / 100

/**
 * The budgets file pinned from one measurement: size gets 25 % headroom rounded up to 0.1 MB,
 * every time a factor of 1.25 against the baseline. Each leaf says where its number came from.
 * An existing `reference` block is kept as it is.
 */
export function pinBudgets(measured, existing, { date, origin }) {
  assertMeasured(measured)
  const stamp = `${origin}, ${date}`
  const max = Math.ceil((measured.wasmGzipBytes * HEADROOM) / SIZE_STEP_BYTES) * SIZE_STEP_BYTES
  const pinned = {
    size: {
      wasmGzipBytes: {
        max,
        origin: `${stamp}: ${measured.wasmGzipBytes} bytes gzip + 25 %, rounded up to 0.1 MB`,
      },
    },
    time: Object.fromEntries(
      TIME_METRICS.map((metric) => [
        metric,
        { maxFactor: HEADROOM, origin: `${stamp}: baseline x ${HEADROOM}` },
      ]),
    ),
  }
  if (existing?.reference !== undefined) pinned.reference = existing.reference
  return pinned
}

/**
 * Compares two lists of `{ frame, sha256 }` samples taken at the same frames. `firstDifferentFrame`
 * is the frame of the first sample that differs or is missing on one side; null when all are equal.
 */
export function compareHashes(a, b) {
  const total = Math.max(a.length, b.length)
  let equal = 0
  let firstDifferentFrame = null
  for (let i = 0; i < total; i++) {
    if (a[i] && b[i] && a[i].sha256 === b[i].sha256) equal++
    else if (firstDifferentFrame === null) firstDifferentFrame = (a[i] ?? b[i]).frame
  }
  return { total, equal, firstDifferentFrame }
}

export function formatParity({ total, equal, firstDifferentFrame }) {
  return firstDifferentFrame === null
    ? `parity: ${equal}/${total} equal`
    : `parity: ${equal}/${total} equal, first difference at frame ${firstDifferentFrame}`
}

/** One frame at 60 Hz: a 1080p step slower than this cannot drive a 60 fps display. */
export const FRAME_60_MS = 1000 / 60

/**
 * The budgets file with a freshly recorded `reference` block; every other key is kept. Throws when
 * the measured step cannot hold 60 fps, so nothing is written for a reference that fails.
 */
export function buildReference(measured, existing, { cpu, gpu, date, origin }) {
  if (!isPositive(measured?.step1080pMs))
    throw new TypeError(`measured step1080pMs is not a positive number: ${measured?.step1080pMs}`)
  if (measured.step1080pMs > FRAME_60_MS)
    throw new RangeError(
      `step1080pMs ${measured.step1080pMs} > ${round2(FRAME_60_MS)} ms: the GPU reference must hold 60 fps`,
    )
  return {
    ...existing,
    reference: { step1080pMs: measured.step1080pMs, cpu, gpu, date, origin },
  }
}
