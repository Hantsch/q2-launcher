import { consoleLines, pushLine } from './engine-console'
import { adaptEngineModule, type EngineFactory, type EngineHost } from './engine-module'

const ENGINE_BASE = '/engine/'

export interface EngineLoader {
  /** Shares one instance between loads until the next `discard`, which drops it for good. */
  load(): Promise<EngineHost>
  discard(): void
  /** Called after every discard, once the dropped instance (if any) is torn down. */
  onDiscard(listener: () => void): () => void
}

function teardown(host: EngineHost): void {
  host.pauseLoop()
  try {
    host.disconnect()
  } catch {
    // An aborted module throws on every call; its canvas must still leave the page.
  }
  host.canvas.remove()
}

// Flows check that a session's end freed the engine; only the fixture engine announces itself on
// `__q2lFakeEngine`, so production exposes nothing. (story 374)
function announceLive(live: boolean): void {
  if ('__q2lFakeEngine' in globalThis) {
    ;(globalThis as unknown as { __q2lEngineLive?: number }).__q2lEngineLive = live ? 1 : 0
  }
}

/** The loader owns the canvas: a WebGL context is bound to its element, so consumers only attach and detach it. */
export function createEngineLoader(importFactory: () => Promise<EngineFactory>): EngineLoader {
  let pending: Promise<EngineHost> | null = null
  let instance: EngineHost | null = null
  const discardListeners = new Set<() => void>()

  const load = (): Promise<EngineHost> => {
    if (pending) return pending
    const canvas = document.createElement('canvas')
    canvas.id = 'q2l-engine-canvas'
    canvas.setAttribute('data-testid', 'replays-engine-canvas')
    const mine: Promise<EngineHost> = importFactory()
      .then((factory) =>
        factory({
          canvas,
          noInitialRun: true,
          locateFile: (p) => `${ENGINE_BASE}${p}`,
          print: pushLine,
          printErr: pushLine,
        }),
      )
      .then((raw) => {
        // Only the fixture engine announces itself on `__q2lFakeEngine`; production exposes nothing.
        if ('__q2lFakeEngine' in globalThis) {
          ;(window as unknown as { __q2lEngineConsole?: () => string[] }).__q2lEngineConsole =
            consoleLines
        }
        const host = adaptEngineModule(raw, canvas)
        if ('__q2lFakeEngine' in globalThis) {
          void import('../export/export-harness').then((m) => m.installExportHarness(host))
        }
        if (pending === mine) {
          instance = host
          announceLive(true)
        } else {
          // A discard while loading dropped `pending`: the late instance would be orphaned.
          teardown(host)
        }
        return host
      })
    mine.catch(() => {
      if (pending !== mine) return
      pending = null
      announceLive(false)
    })
    pending = mine
    announceLive(true)
    return mine
  }

  const discard = (): void => {
    const old = instance
    instance = null
    pending = null
    if (old) teardown(old)
    announceLive(false)
    for (const listener of [...discardListeners]) listener()
  }

  const onDiscard = (listener: () => void): (() => void) => {
    discardListeners.add(listener)
    return () => {
      discardListeners.delete(listener)
    }
  }

  window.addEventListener('pagehide', discard)
  return { load, discard, onDiscard }
}

const engineUrl = `${ENGINE_BASE}q2pro.js`

export const engineLoader = createEngineLoader(
  async () => ((await import(/* @vite-ignore */ engineUrl)) as { default: EngineFactory }).default,
)
