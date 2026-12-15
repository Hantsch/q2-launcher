/**
 * The Quake II engines/clients the launcher knows about.
 *
 * `r1q2` is the primary target; the rest exist so that detection can *classify*
 * what it finds on disk instead of throwing it away, and so the later modules
 * (config, mods, assets) can branch on engine capabilities.
 */
export type EngineKind =
  | 'r1q2'
  | 'q2pro'
  | 'yquake2'
  | 'kmquake2'
  | 'vkquake2'
  | 'q2rtx'
  | 'vanilla'
  | 'remaster'
  | 'custom'
  | 'unknown'

/** Where an engine keeps the files it writes (configs, saves, screenshots). */
export type WriteDirStrategy =
  /** Classic behaviour: writes straight back into `<root>/baseq2`. */
  | 'install-dir'
  /** Writes into a per-user directory (e.g. `%APPDATA%` / `~/.yq2`). */
  | 'user-dir'
  | 'unknown'

export interface EngineDefinition {
  kind: EngineKind
  /** Short label for the UI. Not translated - these are product names. */
  label: string
  /**
   * Whether this engine is fully supported by the launcher today. `false` does
   * not mean detection degrades it to `unknown` - it still gets classified and
   * labelled normally, just flagged as not fully supported in the UI.
   */
  supported: boolean
  /**
   * Engine executables, most specific first, matched case-insensitively against
   * the file names directly inside the installation root.
   */
  executables: string[]
  /** Dedicated-server binaries: recognised, but never auto-picked as the client to launch. */
  dedicatedExecutables: string[]
  /**
   * Files (relative to the installation root) whose presence is strong evidence
   * for this engine. Used to disambiguate engines that reuse `quake2.exe`.
   */
  markers: string[]
  /** Config files this engine reads/writes, for the future config module. */
  configFileCandidates: string[]
  /** Does it support classic mod loading via `+set game <dir>`? */
  supportsFsGame: boolean
  writeDirStrategy: WriteDirStrategy
  /**
   * Engine-specific switches the launcher always passes. Kept as data so a
   * wrong entry is a one-line fix rather than a change in the launch code.
   */
  defaultArgs: string[]
  homepage?: string
  /** Shown in the UI when an engine has caveats. i18n key. */
  noteKey?: string
}

/**
 * Detection table. Order matters: the first definition whose markers or
 * executables match wins, so specific engines must precede `vanilla`
 * (several source ports still ship a plain `quake2.exe`).
 *
 * NOTE: executable and marker names for engines other than r1q2/q2pro are
 * best-effort and deliberately data-driven - correcting an entry here is the
 * only change needed to fix classification. See docs/ROADMAP.md.
 */
export const ENGINE_DEFINITIONS: readonly EngineDefinition[] = [
  {
    kind: 'r1q2',
    label: 'R1Q2',
    supported: true,
    executables: ['r1q2.exe', 'r1q2'],
    dedicatedExecutables: ['r1q2ded.exe', 'r1q2ded'],
    markers: ['r1q2.exe', 'r1q2ded.exe'],
    // There is no `r1q2.cfg`. r1q2 knows default.cfg (shipped inside pak0),
    // config.cfg (engine-written), autoexec.cfg (user) and postinit.cfg - an
    // r1q2 addition that runs after video/sound/input init.
    configFileCandidates: ['config.cfg', 'autoexec.cfg', 'postinit.cfg'],
    supportsFsGame: true,
    // r1q2 has no user directory of any kind: no homedir cvar, no -portable, no
    // Documents redirection. `config.cfg` is written to <install>/<gamedir>/,
    // so the install tree itself must be writable.
    writeDirStrategy: 'install-dir',
    defaultArgs: ['-nopathcheck'],
    homepage: 'https://www.r1ch.net/projects/r1q2',
    noteKey: 'engine.note.r1q2',
  },
  {
    kind: 'q2pro',
    label: 'Q2PRO',
    supported: true,
    // The 64-bit Windows build comes first: when both builds sit in one root it is the client
    // detection and ranking prefer (story 273).
    executables: ['q2pro64.exe', 'q2pro.exe', 'q2pro'],
    dedicatedExecutables: ['q2proded.exe', 'q2proded'],
    // 'q2pro' (no extension) is the Linux binary name, alongside the Windows ones.
    markers: ['q2pro64.exe', 'q2pro.exe', 'q2pro'],
    configFileCandidates: ['q2pro.cfg', 'config.cfg'],
    supportsFsGame: true,
    // Q2PRO does have a `homedir` cvar, unlike r1q2.
    writeDirStrategy: 'user-dir',
    defaultArgs: [],
    homepage: 'https://github.com/skullernet/q2pro',
  },
  {
    kind: 'yquake2',
    label: 'Yamagi Quake II',
    supported: false,
    executables: ['yquake2.exe', 'quake2.exe', 'quake2'],
    dedicatedExecutables: ['q2ded.exe', 'q2ded'],
    // yquake2 ships renderer libraries the original never had - Linux ships `.so` and macOS ships
    // `.dylib`, alongside the Windows `.dll` ones.
    markers: [
      'ref_gl3.dll',
      'ref_gles3.dll',
      'ref_gl1.dll',
      'baseq2/game.dll',
      'ref_gl3.so',
      'ref_gles3.so',
      'ref_gl1.so',
      'baseq2/game.so',
      'ref_gl3.dylib',
      'ref_gles3.dylib',
      'ref_gl1.dylib',
      'baseq2/game.dylib',
    ],
    configFileCandidates: ['yq2.cfg', 'config.cfg'],
    supportsFsGame: true,
    writeDirStrategy: 'user-dir',
    defaultArgs: [],
    homepage: 'https://www.yamagi.org/quake2/',
  },
  {
    kind: 'kmquake2',
    label: 'KMQuake II',
    supported: false,
    executables: ['kmquake2.exe', 'kmquake2'],
    dedicatedExecutables: ['kmquake2ded.exe'],
    markers: ['kmquake2.exe'],
    configFileCandidates: ['kmq2config.cfg', 'config.cfg'],
    supportsFsGame: true,
    writeDirStrategy: 'install-dir',
    defaultArgs: [],
    homepage: 'https://www.markshan.com/knightmare/',
  },
  {
    kind: 'vkquake2',
    label: 'vkQuake2',
    supported: false,
    executables: ['vkquake2.exe', 'quake2_vk.exe'],
    dedicatedExecutables: [],
    markers: ['vkquake2.exe', 'quake2_vk.exe'],
    configFileCandidates: ['config.cfg'],
    supportsFsGame: true,
    writeDirStrategy: 'install-dir',
    defaultArgs: [],
    homepage: 'https://github.com/kondrak/vkQuake2',
  },
  {
    kind: 'q2rtx',
    label: 'Quake II RTX',
    supported: false,
    executables: ['q2rtx.exe', 'quake2rtx.exe'],
    dedicatedExecutables: ['q2rtxded.exe'],
    markers: ['q2rtx.exe', 'quake2rtx.exe'],
    configFileCandidates: ['q2rtx.cfg', 'config.cfg'],
    supportsFsGame: true,
    writeDirStrategy: 'install-dir',
    defaultArgs: [],
    homepage: 'https://github.com/NVIDIA/Q2RTX',
  },
  {
    kind: 'remaster',
    label: 'Quake II (2023 Remaster)',
    supported: false,
    executables: ['quake2ex_steam.exe', 'quake2ex.exe', 'quake2ex_gog.exe'],
    dedicatedExecutables: [],
    // Deliberately NOT keyed on the `rerelease` directory: the Steam build of
    // Quake II ships the classic game in the install root *and* the remaster in
    // `rerelease/`, so a directory marker would misclassify a perfectly good
    // classic install as the remaster.
    markers: ['quake2ex_steam.exe', 'quake2ex.exe', 'quake2ex_gog.exe'],
    // Different engine, different game API, different config location
    // (%USERPROFILE%\Saved Games\Nightdive Studios\Quake II\).
    configFileCandidates: [],
    supportsFsGame: false,
    writeDirStrategy: 'user-dir',
    defaultArgs: [],
    noteKey: 'engine.note.remaster',
  },
  {
    kind: 'vanilla',
    label: 'Quake II (original)',
    supported: false,
    executables: ['quake2.exe', 'quake2'],
    dedicatedExecutables: ['q2ded.exe'],
    markers: ['quake2.exe'],
    configFileCandidates: ['config.cfg'],
    supportsFsGame: true,
    writeDirStrategy: 'install-dir',
    defaultArgs: [],
  },
]

/** Engine definitions the launcher fully supports today, in table order. */
export const SUPPORTED_ENGINE_DEFINITIONS: readonly EngineDefinition[] = ENGINE_DEFINITIONS.filter(
  (definition) => definition.supported,
)

export function getEngineDefinition(kind: EngineKind): EngineDefinition | undefined {
  return ENGINE_DEFINITIONS.find((e) => e.kind === kind)
}

/**
 * Whether `kind` is a fully supported engine. `custom` and `unknown` are not
 * rows in `ENGINE_DEFINITIONS` at all - fallback/sentinel kinds - so they are
 * never supported.
 */
export function isEngineSupported(kind: EngineKind): boolean {
  return getEngineDefinition(kind)?.supported ?? false
}

/** A known engine found in an installation root, with every one of its clients there. */
export interface DetectedEngine {
  kind: EngineKind
  /** The preferred client - always `executablePaths[0]`. */
  executablePath: string
  /** Every client of this engine in the root, in the definition's `executables` order. */
  executablePaths: string[]
  supported: boolean
}

/**
 * The engine an installation defaults to: Q2PRO when present, else the first other supported
 * engine in table order, else whatever was found first, else what marker classification said.
 */
export function defaultEngineKind(
  engines: readonly DetectedEngine[],
  classified: EngineKind,
): EngineKind {
  if (engines.some((e) => e.kind === 'q2pro')) return 'q2pro'
  const supported = ENGINE_DEFINITIONS.find(
    (d) => d.supported && engines.some((e) => e.kind === d.kind),
  )
  if (supported) return supported.kind
  return engines[0]?.kind ?? classified
}

export function engineLabel(kind: EngineKind): string {
  if (kind === 'custom') return 'Custom'
  if (kind === 'unknown') return 'Unknown engine'
  return getEngineDefinition(kind)?.label ?? kind
}
