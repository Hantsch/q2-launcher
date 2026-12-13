// Types for `node-parity.mjs`, so `vitest.config.ts` typechecks its import.
export declare function readPinnedNode(root: string): string
export declare function nodeParity(
  pinned: string,
  actual: string,
  options?: { exact?: boolean; electron?: string },
): { ok: boolean; message: string }
export declare function warnOnNodeMismatch(options: {
  root: string
  actual?: string
  electron?: string
  warn?: (message: string) => void
}): void
export declare function refuseOnNodeMismatch(options: {
  root: string
  actual?: string
  electron?: string
  error?: (message: string) => void
}): boolean
