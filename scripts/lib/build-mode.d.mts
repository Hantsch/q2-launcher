// Types for `build-mode.mjs`, so `electron.vite.config.ts` is typed without pulling `scripts/` into a TS project.
import type { Plugin } from 'vite'

export declare const BUILD_MODE_FILE: string
export declare function buildModePlugin(mode: string): Plugin
export declare function readBuildMode(root: string): 'development' | 'production' | null
