// Pure helpers of the smoke's capture mode, shared by harness.mjs (arguments) and main.mjs
// (PNG and letterbox checks). No electron, no fs. (story 301)

/** The CSS box the capture is previewed in; the buffer is letterboxed into it. */
export const PREVIEW = { width: 800, height: 600 }

/** Parses `<W>x<H>`; null when it is not two positive integers up to 8192. */
export function parseCaptureSize(text) {
  const match = /^(\d{1,5})x(\d{1,5})$/.exec(String(text))
  if (!match) return null
  const [width, height] = [Number(match[1]), Number(match[2])]
  if (width < 1 || height < 1 || width > 8192 || height > 8192) return null
  return { width, height }
}

/** Width and height from a PNG's IHDR chunk, or null when the bytes are not a PNG. */
export function pngSize(bytes) {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
  if (bytes.length < 24 || signature.some((b, i) => bytes[i] !== b)) return null
  if (String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]) !== 'IHDR') return null
  const u32 = (at) =>
    ((bytes[at] << 24) | (bytes[at + 1] << 16) | (bytes[at + 2] << 8) | bytes[at + 3]) >>> 0
  return { width: u32(16), height: u32(20) }
}

const BAND_MARGIN = 2
const CHANNEL_TOLERANCE = 8

/**
 * The letterbox bands `object-fit: contain` leaves when a WxH buffer is shown in the preview box,
 * each shrunk by a 2 px margin against edge filtering: top/bottom for an aspect wider than 4:3,
 * left/right for a narrower one, none at 4:3. Rects are in preview pixels.
 */
export function letterboxBands(width, height, box = PREVIEW) {
  const shown = (box.width * height) / width
  if (Math.abs(shown - box.height) < 1) return null
  if (shown < box.height) {
    const band = Math.floor((box.height - shown) / 2) - BAND_MARGIN
    const centre = {
      x: 0,
      y: band + 2 * BAND_MARGIN,
      w: box.width,
      h: Math.floor(shown) - 2 * BAND_MARGIN,
    }
    return {
      bands: [
        { x: 0, y: 0, w: box.width, h: band },
        { x: 0, y: box.height - band, w: box.width, h: band },
      ],
      centre,
    }
  }
  const shownW = (box.height * width) / height
  const band = Math.floor((box.width - shownW) / 2) - BAND_MARGIN
  return {
    bands: [
      { x: 0, y: 0, w: band, h: box.height },
      { x: box.width - band, y: 0, w: band, h: box.height },
    ],
    centre: {
      x: band + 2 * BAND_MARGIN,
      y: 0,
      w: Math.floor(shownW) - 2 * BAND_MARGIN,
      h: box.height,
    },
  }
}

/** True when every pixel of the rect in a BGRA bitmap is the background colour. */
export function rectIsBackground(bitmap, stride, rect, background) {
  const { r, g, b } = background
  for (let y = rect.y; y < rect.y + rect.h; y++)
    for (let x = rect.x; x < rect.x + rect.w; x++) {
      const i = (y * stride + x) * 4
      if (
        Math.abs(bitmap[i] - b) > CHANNEL_TOLERANCE ||
        Math.abs(bitmap[i + 1] - g) > CHANNEL_TOLERANCE ||
        Math.abs(bitmap[i + 2] - r) > CHANNEL_TOLERANCE
      )
        return false
    }
  return true
}

/**
 * Checks a capture of the preview box (BGRA, `stride` px per row): the bands are uniformly the
 * page background and the centre is not. Returns a failure message, or null.
 */
export function letterboxFailure(bitmap, stride, width, height, background) {
  const layout = letterboxBands(width, height)
  if (!layout) return null
  for (const band of layout.bands)
    if (!rectIsBackground(bitmap, stride, band, background))
      return `letterbox: band ${JSON.stringify(band)} is not the page background`
  if (rectIsBackground(bitmap, stride, layout.centre, background))
    return 'letterbox: the centre shows only the page background'
  return null
}
