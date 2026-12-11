/**
 * Launch parameters as the user types them: one line of text that becomes the argument list handed
 * to the game (story 365).
 *
 * Pure, `src/shared` — the text is split here, never by a shell. Whitespace separates arguments and
 * a double quote groups text containing whitespace. There are no escape sequences: a backslash is
 * an ordinary character, because Windows paths (`C:\games\q2`) must survive untouched.
 *
 * A refusal carries an i18n key (plus its interpolation params), never English prose.
 */

/** Same limits the IPC schema enforces on `installations:update`'s `launchArgs`. */
export const LAUNCH_ARGS_MAX_COUNT = 64
export const LAUNCH_ARG_MAX_LENGTH = 500

export type LaunchParamsErrorKey =
  | 'installations.launchParams.error.unbalancedQuote'
  | 'installations.launchParams.error.tooMany'
  | 'installations.launchParams.error.tooLong'

export type LaunchParamsResult =
  { ok: true; args: string[] } | { ok: false; key: LaunchParamsErrorKey; params?: { max: number } }

export function parseLaunchParams(text: string): LaunchParamsResult {
  const args: string[] = []
  let current = ''
  // Distinguishes an empty quoted argument (`""`) from the gap between two arguments.
  let inArgument = false
  let inQuotes = false

  for (const char of text) {
    if (char === '"') {
      inQuotes = !inQuotes
      inArgument = true
    } else if (!inQuotes && /\s/.test(char)) {
      if (inArgument) args.push(current)
      current = ''
      inArgument = false
    } else {
      current += char
      inArgument = true
    }
  }

  if (inQuotes) return { ok: false, key: 'installations.launchParams.error.unbalancedQuote' }
  if (inArgument) args.push(current)

  if (args.length > LAUNCH_ARGS_MAX_COUNT) {
    return {
      ok: false,
      key: 'installations.launchParams.error.tooMany',
      params: { max: LAUNCH_ARGS_MAX_COUNT },
    }
  }
  if (args.some((arg) => arg.length > LAUNCH_ARG_MAX_LENGTH)) {
    return {
      ok: false,
      key: 'installations.launchParams.error.tooLong',
      params: { max: LAUNCH_ARG_MAX_LENGTH },
    }
  }
  return { ok: true, args }
}

/** The inverse of `parseLaunchParams` for any argument list without a `"` (an argument cannot carry one). */
export function formatLaunchParams(args: readonly string[]): string {
  return args.map((arg) => (arg === '' || /\s/.test(arg) ? `"${arg}"` : arg)).join(' ')
}
