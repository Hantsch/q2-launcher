import { join } from 'node:path'

import { AAC_POLYFILL } from '../../shared/aac-polyfill-flag'

import { isSafeNewsImageFileName } from './news-image-paths'
import type { UiHarness } from './ui-harness'

/**
 * Story 035: the whole decidable part of "how does the renderer document get to the window,
 * and what CSP travels with it" — kept free of `electron` so it can be unit-tested without
 * booting Electron. `src/main/index.ts` and `src/main/window.ts` wire this up; they own the
 * `protocol`/`session`/`BrowserWindow` calls this module has no business making.
 */

/** Privileged custom scheme the production renderer is served from instead of `file://`. */
export const RENDERER_SCHEME = 'q2launcher'

/** Host part of the scheme's URL — `q2launcher://app` is what `'self'` then resolves to. */
export const RENDERER_HOST = 'app'

export const RENDERER_ORIGIN = `${RENDERER_SCHEME}://${RENDERER_HOST}`

export const RENDERER_INDEX_URL = `${RENDERER_ORIGIN}/index.html`

/** Story 187: the cinema overlay's page - a second entry on the same origin, so the same CSP applies. */
export const RENDERER_CINEMA_URL = `${RENDERER_ORIGIN}/cinema.html`

/**
 * The polyfill's encoder runs in a blob Worker, so only a build that ships it may name `blob:` as a
 * worker source; any other build keeps its policy byte-for-byte (story 306).
 */
export function cspFor(base: string, opts: { aacPolyfill: boolean }): string {
  return opts.aacPolyfill ? `${base}; worker-src 'self' blob:` : base
}

/**
 * Defence in depth for the renderer: a strict CSP, no permission grants, and no navigation away
 * from our own content. The renderer is local, trusted code - these are the guardrails that keep
 * it that way if a dependency turns hostile.
 *
 * The dev server needs inline/eval for React Fast Refresh and a websocket for HMR. Its `style-src
 * 'unsafe-inline'` is a deliberate dev-only allowance - Vite/React Fast Refresh injects
 * `<style>` blocks for HMR - and is not drift from `PRODUCTION_CSP` below.
 */
const DEV_CSP_BASE =
  "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' ws: wss: http://localhost:* http://127.0.0.1:*"

/**
 * Production allows no inline styles: dynamic values go through React's `style` prop (and CSS
 * custom properties), which React applies via `node.style.setProperty(...)` - a CSSOM write that
 * `style-src` does not govern at all. Only parsed `style="..."` HTML attributes and literal
 * `<style>` blocks are subject to this directive, and the renderer has neither.
 */
// Invariant: only 'wasm-unsafe-eval' is allowed here, never 'unsafe-eval' - the engine's
// WebAssembly is compiled in the launcher document, which must not gain string-eval (story 288).
const PRODUCTION_CSP_BASE =
  "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'"

export const DEV_CSP = cspFor(DEV_CSP_BASE, { aacPolyfill: AAC_POLYFILL })
export const PRODUCTION_CSP = cspFor(PRODUCTION_CSP_BASE, { aacPolyfill: AAC_POLYFILL })

export interface ResolveRendererSourceInput {
  isDev: boolean
  /** `ELECTRON_RENDERER_URL` when the Vite dev server is up, `undefined`/empty otherwise. */
  devServerUrl: string | undefined
}

export type RendererSource = { kind: 'dev-server'; url: string } | { kind: 'scheme' }

/**
 * The single mode decision both `index.ts` (which CSP hook to register) and `window.ts` (which
 * URL to load) read. Deliberately keyed off the dev server being present, not merely `isDev` -
 * an unpackaged dev build with no dev server (e.g. the UI-verification harness) must still get
 * the production scheme and policy.
 */
export function resolveRendererSource(input: ResolveRendererSourceInput): RendererSource {
  if (input.isDev && input.devServerUrl) {
    return { kind: 'dev-server', url: input.devServerUrl }
  }
  return { kind: 'scheme' }
}

/** `resolveRendererSource` over an environment: the dev server's presence decides, not `isDev`. */
export function rendererSourceFromEnv(
  env: Readonly<Record<string, string | undefined>>,
): RendererSource {
  const devServerUrl = env['ELECTRON_RENDERER_URL']
  return resolveRendererSource({ isDev: Boolean(devServerUrl), devServerUrl })
}

/** The URL the cinema overlay loads: the dev server's `cinema.html`, or the scheme's in production. */
export function rendererCinemaUrl(source: RendererSource): string {
  return source.kind === 'dev-server'
    ? `${source.url.replace(/\/+$/, '')}/cinema.html`
    : RENDERER_CINEMA_URL
}

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  // The boot splash hero (`src/renderer/src/assets/boot-hero.avif`) is the one bitmap the bundle
  // emits; without this entry it would be served as `application/octet-stream` and only render
  // because Chromium sniffs image bytes.
  '.avif': 'image/avif',
  '.ico': 'image/vnd.microsoft.icon',
  '.json': 'application/json',
  '.wasm': 'application/wasm',
  // Story 084: the remaining extensions the news-image cache is ever allowed to hold
  // (`SAFE_NEWS_IMAGE_EXTENSIONS` in `lib/news-image-paths.ts`; `.png` is already above).
  // Cached slide images are served through the same content-type inference as the bundle.
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
}

const DEFAULT_MIME_TYPE = 'application/octet-stream'

function extensionOf(path: string): string {
  const lastDot = path.lastIndexOf('.')
  const lastSlash = path.lastIndexOf('/')
  if (lastDot === -1 || lastDot < lastSlash) return ''
  return path.slice(lastDot)
}

function mimeTypeFor(path: string): string {
  return MIME_TYPES[extensionOf(path)] ?? DEFAULT_MIME_TYPE
}

/**
 * Joins `root` with a request path the same way `node:path.join` would, then verifies the
 * result stays inside `root` - the pure equivalent of `path.join` + a containment check, kept
 * local so this file needs no `node:path` import (and stays testable with fake paths that don't
 * necessarily exist on disk).
 */
function resolveWithinRoot(root: string, requestPath: string): string | null {
  const normalizedRoot = root.replace(/\\/g, '/').replace(/\/+$/, '')
  // A decoded segment can smuggle in a literal backslash (e.g. from `%5C` in the request URL).
  // `fs.readFile` treats `\` as a path separator on Windows, so it must be normalized to `/`
  // here - same as `root` above - before splitting into segments, or a token like `..\..\` would
  // be treated as one opaque segment instead of two `..` tokens the stack guard below rejects.
  const segments = requestPath.replace(/\\/g, '/').split('/')

  const stack: string[] = []
  for (const segment of segments) {
    if (segment === '' || segment === '.') continue
    if (segment === '..') {
      if (stack.length === 0) return null // would climb above root
      stack.pop()
      continue
    }
    stack.push(segment)
  }

  return `${normalizedRoot}/${stack.join('/')}`
}

/**
 * Story 084: the path prefix cached slide images are served under - `q2launcher://app` +
 * this + a bare file name. Deliberately a second *path* on the existing host, not a second host:
 * another host would be another origin, and `img-src 'self'` would then need widening, which
 * story 084 (the production CSP is byte-for-byte unchanged) forbids.
 */
export const NEWS_IMAGE_PATH_PREFIX = '/news-image/'

/** The news-image cache as far as serving it is concerned (story 084). */
export interface NewsImageSource {
  /** Absolute path to the cache directory (`getNewsImagesCacheDir()`, `userData/cache/news-images`). */
  root: string
  /** Injectable file reader, same seam as the renderer root's. */
  readFile: (path: string) => Promise<Buffer>
}

/** Path prefix the engine artefacts are served under, a path on the existing host (story 288). */
export const ENGINE_PATH_PREFIX = '/engine/'

/** The only names the engine route ever serves. */
export const ENGINE_FILE_NAMES = ['q2pro.js', 'q2pro.wasm'] as const

/** The engine artefact directory as far as serving it is concerned (story 288). */
export interface EngineSource {
  /** Absolute path to the directory holding the engine artefacts. */
  root: string
  readFile: (path: string) => Promise<Buffer>
  /** Called when an engine read fails, at most once per handler instance. */
  onMissing: () => void
}

/**
 * The directory the engine route serves from. Only an open harness gate may redirect it, so a
 * production launch never reads `Q2L_UI_ENGINE_DIR`; the file-name allowlist applies either way.
 */
export function resolveEngineRoot(harness: UiHarness, shippedRoot: string, debug: boolean): string {
  const override = harness.read('Q2L_UI_ENGINE_DIR')
  if (override !== undefined && override.length > 0) return override
  return debug ? join(shippedRoot, 'debug') : shippedRoot
}

/** The debug engine build is a developer switch: a packaged launcher never honours it. */
export function engineDebugRequested(
  env: Readonly<Record<string, string | undefined>>,
  isPackaged: boolean,
): boolean {
  return !isPackaged && env.Q2L_ENGINE_DEBUG === '1'
}

/** Path prefix the integrated demo session's game data is served under (story 289). */
export const ENGINE_DATA_PATH_PREFIX = '/engine-data/'

/**
 * A file the session has already opened and verified. The route streams from it and never
 * re-opens anything by path: a path opened after the check could be swapped in between (story 329).
 */
export interface EngineDataFile {
  stream: () => ReadableStream<Uint8Array>
  close: () => Promise<void>
}

export type EngineDataEntry =
  | { kind: 'file'; file: EngineDataFile; size: number }
  | { kind: 'bytes'; bytes: Uint8Array; size: number }

/** What the engine-data route asks main for; the route never sees a path from the request. */
export interface EngineDataSource {
  resolve: (token: string, index: number) => Promise<EngineDataEntry | null>
}

/**
 * The Vite dev server knows neither the engine artefacts nor a session's game data. Returns the
 * scheme URL main answers such a dev-origin request from, or null when the dev server answers it.
 */
export function devEngineRequestUrl(requestUrl: string, devServerUrl: string): string | null {
  let url: URL
  let devServer: URL
  try {
    url = new URL(requestUrl)
    devServer = new URL(devServerUrl)
  } catch {
    // An unparsable URL is no engine route: the dev server answers it.
    return null
  }
  if (url.origin !== devServer.origin) return null
  const engineRoute =
    url.pathname.startsWith(ENGINE_PATH_PREFIX) || url.pathname.startsWith(ENGINE_DATA_PATH_PREFIX)
  return engineRoute ? `${RENDERER_ORIGIN}${url.pathname}` : null
}

const ENGINE_DATA_TOKEN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const ENGINE_DATA_INDEX = /^(0|[1-9][0-9]{0,5})$/

export interface CreateRendererProtocolHandlerInput {
  /** Absolute path to the built renderer directory (`out/renderer` in production). */
  root: string
  /** CSP header value attached to every response this handler produces. */
  csp: string
  /** Injectable file reader so tests can supply an in-memory implementation. */
  readFile: (path: string) => Promise<Buffer>
  /**
   * Second, separate root for cached feed images (story 084). Optional: a handler built
   * without it answers every `/news-image/` request with a 404 - the feature is then absent, not
   * broken. Foreign bytes get their own root on purpose; putting them under the renderer root
   * would mean downloaded content living inside `out/renderer`.
   */
  newsImages?: NewsImageSource
  /** Third root, for the engine artefacts; absent means every `/engine/` request is a 404. */
  engine?: EngineSource
  /** Game data of a live integrated session; absent means every `/engine-data/` request is a 404. */
  engineData?: EngineDataSource
}

/**
 * Builds the `(request: Request) => Promise<Response>` handler `protocol.handle(RENDERER_SCHEME,
 * ...)` registers. Owns the response instead of delegating to `net.fetch(file://...)` so the
 * content type and the CSP header are deterministic and unit-testable without Electron.
 */
export function createRendererProtocolHandler(
  input: CreateRendererProtocolHandlerInput,
): (request: Request) => Promise<Response> {
  const { root, csp, readFile, newsImages, engine, engineData } = input
  let engineMissingReported = false

  // Every response this handler returns must carry the CSP - including 404s, so a missing or
  // corrupt file inside the packaged asar still produces a policy-protected document instead of
  // a policy-less fail-open one. Built per handler instance since it closes over `csp`.
  const notFound = (): Response =>
    new Response(null, { status: 404, headers: { 'Content-Security-Policy': csp } })

  /**
   * Serves one file from a side root, given the decoded path *after* the route prefix (story 084
   * news images, story 288 engine). A side route never falls through to the renderer root - every
   * failure returns a 404 here - and accepts nothing but a bare file name approved by
   * `isAllowedName`: a name validated as a name, not a path sanitised after the fact. For news
   * images that is `isSafeNewsImageFileName` (the one owner of what the cache may ever contain,
   * `lib/news-image-paths.ts`), which rejects a separator, a `..` token and a nested path.
   */
  const serveFromSideRoot = async (
    source: { root: string; readFile: (path: string) => Promise<Buffer> },
    fileName: string,
    isAllowedName: (name: string) => boolean,
    onReadFailure?: () => void,
  ): Promise<Response> => {
    if (!isAllowedName(fileName)) return notFound()

    // Defence in depth at the statement that actually reads, mirroring the "re-check the rule
    // where it matters" discipline of `modules/home/images/image-cache.ts`'s delete path: a name
    // that got this far cannot contain a separator, so this can only ever be a direct child of
    // the root - and if that ever stops being true, the containment check says no.
    const resolvedPath = resolveWithinRoot(source.root, fileName)
    if (resolvedPath === null) return notFound()

    let contents: Buffer
    try {
      contents = await source.readFile(resolvedPath)
    } catch {
      // ENOENT: a side-root file that is gone is a 404
      onReadFailure?.()
      return notFound()
    }

    return new Response(contents, {
      status: 200,
      headers: {
        'Content-Type': mimeTypeFor(resolvedPath),
        'Content-Security-Policy': csp,
      },
    })
  }

  const serveNewsImage = (fileName: string): Promise<Response> =>
    newsImages
      ? serveFromSideRoot(newsImages, fileName, isSafeNewsImageFileName)
      : Promise.resolve(notFound())

  // The engine artefacts: same shape as the news-image route, with a fixed allowlist (story 288).
  const serveEngine = (fileName: string): Promise<Response> =>
    engine
      ? serveFromSideRoot(
          engine,
          fileName,
          (name) => (ENGINE_FILE_NAMES as readonly string[]).includes(name),
          () => {
            if (engineMissingReported) return
            engineMissingReported = true
            engine.onMissing()
          },
        )
      : Promise.resolve(notFound())

  // The shape is validated before `resolve` is asked: only `<uuid>/<index>` ever reaches main,
  // and the file served is whatever the session pinned for that token, never a request path.
  const serveEngineData = async (rest: string): Promise<Response> => {
    if (!engineData) return notFound()
    const parts = rest.split('/')
    const [token, indexText] = parts
    if (
      parts.length !== 2 ||
      token === undefined ||
      indexText === undefined ||
      !ENGINE_DATA_TOKEN.test(token) ||
      !ENGINE_DATA_INDEX.test(indexText)
    ) {
      return notFound()
    }

    let entry: EngineDataEntry | null
    try {
      entry = await engineData.resolve(token, Number(indexText))
    } catch {
      // A stale token or index is a plain 404; the renderer never learns why.
      return notFound()
    }
    if (entry === null) return notFound()

    const headers = {
      'Content-Type': 'application/octet-stream',
      'Content-Length': String(entry.size),
      'Cache-Control': 'no-store',
      'Content-Security-Policy': csp,
    }
    if (entry.kind === 'bytes') {
      // A Uint8Array is a valid BodyInit at runtime; the node tsconfig lacks the DOM BodyInit typing.
      return new Response(entry.bytes as unknown as ArrayBuffer, { status: 200, headers })
    }
    let stream: ReadableStream<Uint8Array>
    try {
      stream = entry.file.stream()
    } catch {
      // An unreadable handle is a 404 like any missing entry; the handle must not leak.
      void entry.file.close().catch(() => undefined)
      return notFound()
    }
    return new Response(stream, { status: 200, headers })
  }

  return async function handleRendererRequest(request: Request): Promise<Response> {
    let url: URL
    try {
      url = new URL(request.url)
    } catch {
      // a malformed request URL is a 404
      return notFound()
    }

    if (url.hostname !== RENDERER_HOST) return notFound()

    // `url.pathname` only collapses literal `/../` sequences - a segment smuggled in as `%2f`
    // (or an otherwise-encoded slash) survives the URL parser untouched and would still contain
    // a live `..` once decoded for the filesystem lookup below. Decoding the whole pathname
    // before splitting on `/` (matching how a real file server resolves it) is what lets
    // `resolveWithinRoot`'s segment-stack check see - and reject - that escape attempt.
    let decodedPath: string
    try {
      decodedPath = decodeURIComponent(url.pathname)
    } catch {
      // URIError: a malformed percent-escape in the path is a 404
      return notFound()
    }

    // Story 084: the news-image route is decided here, on the *decoded* path and before the
    // renderer root is consulted at all - so a cached image can never be looked up inside
    // `out/renderer`, and a `/news-image/...` request can never reach `resolveWithinRoot(root,
    // ...)` to be resolved against the renderer root. Deciding it on the decoded path (rather
    // than on `url.pathname`) means an escape attempt smuggled in as `%2f` lands in the branch
    // that rejects it by name, instead of missing the prefix and falling through.
    if (decodedPath.startsWith(NEWS_IMAGE_PATH_PREFIX)) {
      return serveNewsImage(decodedPath.slice(NEWS_IMAGE_PATH_PREFIX.length))
    }

    // Same rule as the news-image route: decided on the decoded path, before the renderer root.
    if (decodedPath.startsWith(ENGINE_PATH_PREFIX)) {
      return serveEngine(decodedPath.slice(ENGINE_PATH_PREFIX.length))
    }

    if (decodedPath.startsWith(ENGINE_DATA_PATH_PREFIX)) {
      // An encoded separator is never legitimate here: the token and index are single segments.
      if (/%(2f|5c)/i.test(url.pathname)) return notFound()
      return serveEngineData(decodedPath.slice(ENGINE_DATA_PATH_PREFIX.length))
    }

    const requestPath = decodedPath === '' || decodedPath === '/' ? '/index.html' : decodedPath

    const resolvedPath = resolveWithinRoot(root, requestPath)
    if (resolvedPath === null) return notFound()

    let contents: Buffer
    try {
      contents = await readFile(resolvedPath)
    } catch {
      // ENOENT/EISDIR: a missing renderer file is a 404
      return notFound()
    }

    return new Response(contents, {
      status: 200,
      headers: {
        'Content-Type': mimeTypeFor(resolvedPath),
        'Content-Security-Policy': csp,
      },
    })
  }
}
