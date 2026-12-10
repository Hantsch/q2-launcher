---
id: 367
title: I see players' q2stats ratings and open their stats
status: ready # draft -> ready -> in-progress -> done
kind: feature
created: 2026-12-10
---

## Requirement

In a server's player list I want each player's q2stats.com rating, to judge the game before I join:
in a duel (at most two players in the game) the 1v1 rating of both players and of every observer,
otherwise everyone's team rating. Clicking a player opens their q2stats.com stats page in my
browser.

Context:

- User feedback, 2026-12-10. The user's rule reads "if players with frags <= 2"; taken here as "at
  most two players in the game".
- q2stats.com (Beta) has a public read API without a key, checked 2026-12-10 (OpenAPI:
  `https://q2stats.com/api/docs/openapi.json`):
  `GET https://q2stats.com/.netlify/functions/elo?type=1v1|team` — rankings, `limit` ≤ 100,
  `offset`; `rank_player=<exact name>` returns one player's ranking or `null`. Fields: `player`,
  `elo`, `rd`, `matches`, `wins`, `losses`, `winrate`. Names match exactly, case included. Ratings
  are recalculated from time to time — no long-lived cache. No terms or rate limits are published.
- Player page (from the user): `https://q2stats.com/player.html?name=<player name>`.
- The roster makes no player/observer distinction today (`ServerPlayersPanel.tsx`, story 122): a
  Quake II status reply carries name, frags and ping only.
- Requests go out from main; the link opens through the app's external-link path.

## Acceptance Criteria

- [ ] **AC1** — With at most two players in the game, every player and observer row shows the 1v1
      rating.
- [ ] **AC2** — With more than two players in the game, every row shows the team rating.
- [ ] **AC3** — The column says which rating it shows (1v1 or Team).
- [ ] **AC4** — A player without a q2stats rating shows no number (a dash), never a default 1500.
- [ ] **AC5** — Clicking a player opens `https://q2stats.com/player.html?name=<URL-encoded name>` in
      the default browser.
- [ ] **AC6** — When q2stats cannot be reached, the roster still shows, with a visible "Ratings
      unavailable" line.

## Open Questions


## Decisions (Sprint)

- A server whose resolved gamemode is duel (or with at most two players) shows 1v1 ratings for everyone including observers; anything else shows team ratings. Rankings are fetched per player with `rank_player` and cached for a few minutes; a setting turns the lookup off (default on) and the privacy notes name q2stats.com; names are sent with Quake II high-bit characters mapped to plain ASCII. Defaults taken without a clarify round.
- Live servers have no duel gamemode (`deriveGamemode` knows ctf/team/deathmatch/coop/single), so the rule is the roster alone: at most two non-bot entries (`isLikelyBot`) → 1v1, else team — the same bot estimate the "waiting for an opponent" marker uses, and bots have no q2stats rating anyway.
- Observers are not visible in a status reply (story 122), so a duel with spectators counts them as players and shows team ratings; this is written into the systems doc's Limitations rather than guessed from frags or ping.
- The rating is `elo` rounded to a whole number; `rd`, matches and winrate are not shown — the 320 px detail pane has room for one number column and the AC asks for the rating only.
- One failed lookup makes the whole answer `unavailable` (every rating cell a dash plus the line), so the list never mixes real numbers with silent gaps.
- Cache: 5 minutes per (kind, mapped name), `null` ("not ranked") cached too, failures never cached — ratings are recalculated now and then, so nothing outlives the session.
- Requests: at most 4 in flight, 5 s timeout, no retries, at most 32 names per call — a full server stays a few seconds of polite traffic against an API with no published rate limit.
- No privacy document exists in the app or repo; "the privacy notes" are the setting's visible hint ("Sends player names to q2stats.com") plus the systems doc's External inputs — creating a privacy page is out of this story's scope.
- The setting is a field of the existing scan settings (`ServersScanSettings.ratingsLookup`), reusing its persist/patch path rather than a new state slot.
- With the lookup off, the rating column is not shown at all, but a name still opens its q2stats page — a click is the user's own action and sends nothing from the app.
- The link and the lookup both use the mapped name (high bit cleared via the existing `fromAltCharset`, control characters dropped, trimmed), so the page opened is the one the rating came from.
- The rating column is not sortable — `PlayerSortKey` stays name/score/ping; no AC asks for sorting.
- The table stays hand-built (DS-C7 `DataTable` is planned); moving the three tables onto a kit `DataTable` is a separate refactor, this story adds a column and a kit `Button variant="link"`.
- Under the UI harness without a q2stats base the service answers `unavailable` without a request (mirrors news skipping its fetch), so `ui:verify` and every other flow never touch the internet.

## Plan

Main fetches q2stats per player on request from the detail pane; the renderer decides 1v1/team from
the roster through a pure shared rule and shows one column plus a link on the name.

1. **Shared (D1):** `src/shared/servers/q2stats.ts` — the kind rule, the name mapping, the player
   URL, the response parse; contract in `src/shared/modules/servers.ts` (`ratingsRead` handler,
   `ratingsLookup` scan setting, default on).
2. **Main (D2):** `src/main/modules/servers/q2stats-ratings.ts` — fetch via `fetchWithPolicy`
   (`src/main/lib/http.ts`), cache, concurrency, harness base override `Q2L_UI_Q2STATS_BASE`
   (`parseHarnessBaseUrl`); handler registered in `index.ts`; setting persisted forgivingly.
3. **Settings (D3):** a `Switch` in Settings > Servers with the hint naming q2stats.com.
4. **Panel + flow (D4):** `useServerRatings` hook, rating column, name as link through
   `app:openExternal`, "Ratings unavailable" line; `servers-detail.mjs` gets a loopback q2stats stub.

Order D1 → D2 → D3 → D4. `net.fetch` never appears in the new main file (layering test); the
transport is the injected `electronNetFetch`, as `scan-service.ts` does it.

## Deliverables

- **D1 — Shared q2stats rules and the contract.** New `src/shared/servers/q2stats.ts`:
  `ratingKindFor(players: ServerPlayer[]): '1v1' | 'team'` (non-bot roster entries by `isLikelyBot`
  from `src/shared/servers/row-markers.ts`; ≤ 2 → `'1v1'`); `q2statsName(name)` (reuse
  `fromAltCharset` from `src/shared/config/syntax/q2-charset.ts`, drop chars < 0x20, trim);
  `q2statsPlayerUrl(name)` → `https://q2stats.com/player.html?name=` + `encodeURIComponent(q2statsName(name))`;
  `Q2STATS_API_BASE = 'https://q2stats.com'`; a zod schema for one `rank_player` reply (`null`, or an
  object with numeric `elo`; anything else is a parse failure) and `parseRankReply` → `number | null`
  (elo rounded) or failure. In `src/shared/modules/servers.ts` (mirror `scanGetSettings`/`favouritesAdd`):
  handler `ratingsRead`, input `{ kind: '1v1' | 'team', names: string[] }` (1–32 names, each 1–64
  chars), result `{ status: 'ok', ratings: Record<string, number | null> } | { status: 'unavailable' } | { status: 'disabled' }`
  keyed by the name as sent; `ratingsLookup: boolean` in `ServersScanSettings`, its schema, the patch
  schema and `DEFAULT_SERVERS_STATE.scan` (`true`). Tests in `src/shared/servers/q2stats.test.ts`:
  "at most two non-bot players ask for 1v1 ratings", "three players ask for team ratings", "a bot
  does not count as a player in the game", "a high-bit name maps to plain ASCII", "the player URL
  encodes the mapped name", "an unranked reply parses as null, never a default rating".
- **D2 — Main ratings service and handler.** New `src/main/modules/servers/q2stats-ratings.ts`:
  `createQ2statsRatings({ fetchImpl, now, baseUrl })`; `read(kind, names)` GETs
  `${base}/.netlify/functions/elo?type=<kind>&rank_player=<encoded mapped name>` per name through
  `fetchWithPolicy` (`src/main/lib/http.ts`; timeout 5 s, retries 0, maxBytes 64 KiB, header
  `Accept: application/json`), at most 4 in flight; cache 5 min per (kind, mapped name) including
  `null`, failures never cached; any failed or unparseable lookup → `{ status: 'unavailable' }`.
  Base: production `Q2STATS_API_BASE`; under the harness gate `Q2L_UI_Q2STATS_BASE` parsed by
  `parseHarnessBaseUrl` (`src/main/lib/ui-harness.ts`, add the var to `UiHarnessVar`), and harness
  without a valid base → `unavailable` with no request — read once at registration, mirror
  `src/main/modules/home/news/harness.ts`. Register `ratingsRead` in `src/main/modules/servers/index.ts`
  (transport `electronNetFetch` as `scan-service.ts:367`); with `scan.ratingsLookup` off it answers
  `{ status: 'disabled' }` without a request. `persisted.ts`: `ratingsLookup` with `.catch(true)`.
  Update `docs/systems/servers-module.md` (handler, External inputs: HTTPS GET to q2stats.com with
  player names, the harness var, Limitations: observers count as players). Tests in
  `src/main/modules/servers/q2stats-ratings.test.ts`: "a ranked player answers their rounded elo",
  "a player q2stats does not know answers null, never 1500", "an unreachable q2stats answers
  unavailable", "a second read within five minutes sends no request", "a failed lookup is asked
  again next time", "the harness without a q2stats base sends nothing", "the harness base must be
  loopback"; `persisted.test.ts` › "a missing ratings setting loads as on".
- **D3 — The setting.** `src/renderer/src/modules/servers/ServersSettingsSection.tsx`: a `Switch`
  (mirror the `autoScanOnOpen` row, `applyScanPatch({ ratingsLookup })`), testid
  `servers-settings-ratings-lookup`, label "Show q2stats ratings" and visible hint "Sends player
  names to q2stats.com when you open a server's details." in
  `src/renderer/src/modules/servers/locale/en.json`. Test in `ServersSettingsSection.test.tsx` ›
  "turning q2stats ratings off patches the scan settings".
- **D4 — Ratings in the players panel, plus its flow.** `src/renderer/src/modules/servers/client.ts`
  (`ratingsRead`); new `useServerRatings.ts` (input: the roster array; kind via `ratingKindFor`; one
  call per distinct roster, stale replies dropped; returns `{ kind, state: 'off' | 'loading' | 'ok' | 'unavailable', ratings }`);
  `ServerPlayersPanel.tsx`: archetype DS-A2 detail pane (reference: the servers browser), hand-built
  table kept (DS-C7 planned) — a fourth, unsortable right-aligned `numeric` column whose header reads
  "1v1" or "Team" (`servers.detail.players.rating.1v1|team`, `<th>` with `aria-label` "1v1 rating" /
  "Team rating"), cell = rounded elo, `—` for `null` or unavailable, empty while loading, column
  absent when `state` is `off`; the name cell becomes a kit `Button variant="link"` (testid
  `servers-detail-player-link`) calling `invoke('app:openExternal', q2statsPlayerUrl(name))` (mirror
  `AboutPanel.tsx:62`); under the table `<p className="text-xs text-ink-muted">` "Ratings
  unavailable" (testid `servers-detail-ratings-unavailable`) when unavailable. Locale keys in
  `locale/en.json`. Tests in `ServerPlayersPanel.test.tsx`: "every row shows the rating of the kind
  the roster asks for", "a player without a rating shows a dash", "an unreachable q2stats keeps the
  roster and says ratings are unavailable", "clicking a name opens their q2stats page". Flow: extend
  `scripts/flows/servers-detail.mjs` with a loopback HTTP q2stats stub (new
  `scripts/lib/q2stats-stub.mjs`; answers `rank_player` from a table, `null` otherwise; started in
  `setup()` and passed as `Q2L_UI_Q2STATS_BASE` like `scripts/flows/news-feed.mjs:155`): server A
  (three players, one ping-0 bot → 1v1) shows header "1v1", the stub's number for a ranked player
  and `—` for an unranked one; clicking a name records
  `https://q2stats.com/player.html?name=…` in `ui-harness-external.json` (helpers as
  `scripts/flows/mods-catalog-detail.mjs:46-65`); after the stub is closed, opening server C shows
  "Ratings unavailable" with its roster. `CHANGELOG.md` under Unreleased/Added: "Server details show
  players' q2stats ratings; click a name for their stats."

## Model Hints

- D2 → deliverable-hard: the cache and harness gate are where it goes subtly wrong — caching a
  failure would pin "unavailable" for five minutes, keying by the raw instead of the mapped name
  splits hits, and a harness branch that falls through to production would make every flow and
  `ui:verify` hit the real q2stats.com.

Review: → default

## Acceptance Tests

- AC1 → unit `src/shared/servers/q2stats.test.ts` › "at most two non-bot players ask for 1v1
  ratings"; e2e `scripts/flows/servers-detail.mjs` › "servers-detail" (server A shows 1v1 ratings
  on every row).
- AC2 → unit `src/shared/servers/q2stats.test.ts` › "three players ask for team ratings"; component
  `src/renderer/src/modules/servers/ServerPlayersPanel.test.tsx` › "every row shows the rating of the
  kind the roster asks for".
- AC3 → component `ServerPlayersPanel.test.tsx` › "every row shows the rating of the kind the roster
  asks for" (header text); e2e `scripts/flows/servers-detail.mjs` › "servers-detail" (header "1v1").
- AC4 → unit `src/main/modules/servers/q2stats-ratings.test.ts` › "a player q2stats does not know
  answers null, never 1500"; component `ServerPlayersPanel.test.tsx` › "a player without a rating
  shows a dash"; e2e `scripts/flows/servers-detail.mjs` › "servers-detail" (unranked row shows `—`).
- AC5 → e2e `scripts/flows/servers-detail.mjs` › "servers-detail" (recorded external URL); unit
  `src/shared/servers/q2stats.test.ts` › "the player URL encodes the mapped name".
- AC6 → unit `q2stats-ratings.test.ts` › "an unreachable q2stats answers unavailable"; e2e
  `scripts/flows/servers-detail.mjs` › "servers-detail" (stub closed → roster plus "Ratings
  unavailable").

## Done
