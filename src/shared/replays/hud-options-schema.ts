/**
 * The HUD options shape alone, so the module contract can validate it without importing the
 * player API (which itself imports the module contract). Pure.
 */
import { z } from 'zod'

export const hudOptionsSchema = z.strictObject({
  draw2d: z.union([z.literal(0), z.literal(1), z.literal(2)]),
  chatHud: z.boolean(),
  crosshair: z.boolean(),
  demoBar: z.boolean(),
  showPause: z.boolean(),
})
export type HudOptions = z.infer<typeof hudOptionsSchema>
