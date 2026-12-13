/**
 * Cinema-mode rules: when the overlay hides itself, and whether cinema can run.
 *
 * Pure by contract: this file lives in `src/shared`, so no `node:*` import, no DOM types, no IPC.
 */

/** Idle time after which the cinema overlay hides itself. */
export const CINEMA_IDLE_MS = 3000

export type CinemaAvailability = { available: true } | { available: false; reason: { key: string } }
