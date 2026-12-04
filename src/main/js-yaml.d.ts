// js-yaml ships no types; release-guard-ffmpeg.test.ts only needs `load`.
declare module 'js-yaml' {
  export function load(source: string): unknown
}
