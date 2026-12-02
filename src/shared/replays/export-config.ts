import { fail, ok, type Outcome } from '../types/common'

const MIN_WIDTH = 320
const MAX_WIDTH = 3840
const MIN_HEIGHT = 240
const MAX_HEIGHT = 2160

/** An export size the encoder can take; H.264 needs even dimensions. Pure: no node, no DOM. (story 301) */
export function validateExportSize(
  width: number,
  height: number
): Outcome<{ width: number; height: number }> {
  const valid =
    Number.isInteger(width) &&
    Number.isInteger(height) &&
    width >= MIN_WIDTH &&
    width <= MAX_WIDTH &&
    height >= MIN_HEIGHT &&
    height <= MAX_HEIGHT &&
    width % 2 === 0 &&
    height % 2 === 0
  return valid ? ok({ width, height }) : fail('replays.export.error.resolution')
}
