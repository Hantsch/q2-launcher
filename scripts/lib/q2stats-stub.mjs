// Loopback stand-in for q2stats.com's `rank_player` lookup (story 367): the UI harness points the
// launcher at it through `Q2L_UI_Q2STATS_BASE`, so a flow never reaches the real site.
import { createServer } from 'node:http'

/** Mirrors `UI_HARNESS_Q2STATS_BASE_ENV` (`src/main/lib/ui-harness.ts`); `.mjs` cannot import `.ts`. */
export const Q2STATS_BASE_ENV = 'Q2L_UI_Q2STATS_BASE'

const RANK_PATH = '/.netlify/functions/elo'

/**
 * `elos` maps a player name to its elo; any other name answers the same wrapper with
 * `ranking: null` (unranked), the shape the real API uses. `requests` collects the raw query string
 * of every lookup received, so a flow can assert which rating kind and which names were asked for.
 */
export async function startQ2statsStub(elos) {
  const requests = []

  const server = createServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1')
    const name = url.searchParams.get('rank_player')
    if (url.pathname !== RANK_PATH || name === null) {
      response.writeHead(404, { 'content-type': 'text/plain' })
      response.end('not found')
      return
    }
    requests.push(url.search.slice(1))
    const elo = Object.hasOwn(elos, name) ? elos[name] : undefined
    const body = {
      status: 'ok',
      type: url.searchParams.get('type'),
      algorithm_version: '2',
      player: name,
      ranking:
        elo === undefined
          ? null
          : {
              rank: 3,
              player: name,
              rating_player: name,
              country_code: null,
              elo,
              rd: 80,
              matches: 10,
              wins: 6,
              losses: 4,
              winrate: 60,
            },
    }
    response.writeHead(200, { 'content-type': 'application/json' })
    response.end(JSON.stringify(body))
  })

  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })

  const { port } = server.address()
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    requests,
    /** Idempotent: a flow closes the stub mid-run and `teardown()` closes it again. */
    close: () =>
      new Promise((resolve) => {
        if (!server.listening) return resolve()
        server.closeAllConnections?.()
        server.close(() => resolve())
      }),
  }
}
