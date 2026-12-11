# Servers module

Status: **Implemented.** The game browser: scans master sources and the LAN for Quake II servers,
lists and filters them, keeps favourites, history and a name watchlist, and joins a server. The
long design reference is [game-browser.md](game-browser.md).

This document describes the module as built. `servers` is a registered module; its contract is
`src/shared/modules/servers.ts`.

## Purpose

- Build the address set (master sources, favourites, manual servers) and query every address in
  two stages (`info`, then `status` on demand), streaming one row per result.
- Show the rows in a sortable, filterable list (mod and map are sets: a row matches any checked
  value; the mod filter also offers Unknown, the rows without a mod; the location filter takes regions, countries, LAN and Unknown) with a detail view (players, rules, reachability, local content) and one-click join.
- Persist the user's sources, favourites, history, scan settings, sort, watchlist and quick
  filters.

## Map

**Main** (`src/main/modules/servers/`)

- `index.ts` — the module: registers every handler and pushes the events.
- `scan-service.ts` / `scan-runner.ts` / `scan-guard.ts` / `scan-merge.ts` — the scan: one scan at a
  time (a second start is refused as a value), the two-stage runner, row merging.
- `scan-scope.ts` / `scan-cadence.ts` / `address-set.ts` / `source-resolution.ts` — which addresses
  a scan covers, auto-refresh timing while the view is active, address-set assembly.
- `master-sources.ts` / `udp-master-source.ts` / `http-list-source.ts` — master source list
  handling and the two transports.
- `server-query.ts` / `ping-samples.ts` / `lan-discovery.ts` — one-server UDP queries, ping sample
  maths, LAN broadcast discovery. Ping is the lowest of 3 `info` samples per server, whole ms (rounded at
  measurement), no extra samples. Stage 2 (`status`) never overrides it; a single-server refresh and LAN
  rounds take their one sample, also whole ms.
- Scan timing (ping accuracy, full-pass budget) is checked only by the manual perf lane `npm run test:perf`; the unit lane checks the scan's shape.
- `favourites.ts` / `history-log.ts` / `quick-filter-entries.ts` — the persisted collections.
- `watchlist-service.ts` / `watchlist-entries.ts` / `watchlist-matcher.ts` /
  `watchlist-regex-host.ts` — watchlist entries and name matching (regex runs isolated).
- `q2stats-ratings.ts` — the ratings lookup: one q2stats.com request per distinct name, at most 4 at once, answers cached 5 minutes; the transport is injected.
- `persisted.ts` — the forgiving parse of the module's state section.
- Location: `scan-service.ts` stamps each row with `location` from `lib/geoip/country-lookup.ts`, an offline country-level lookup over the bundled DB-IP database (`resources/geoip/dbip-country-lite.mmdb`, attributed under Settings > About). It locates the server's own IPv4, never the user's: private addresses are LAN, unresolved ones Unknown. No network is used, and `location` is computed per scan, never persisted.

**Shared** (`src/shared/`, pure)

- `modules/servers.ts` — handler maps, events, schemas, state types and defaults.
- `servers/` — `address.ts`, `protocol.ts`, `info-reply.ts`, `status-reply.ts`,
  `master-records.ts`, `http-list.ts`, `master-source-address.ts`, `list-filter.ts`,
  `list-sort.ts`, `player-sort.ts`, `quick-filters.ts`, `row-markers.ts`, `dmflags.ts`, `q2stats.ts` (which rating a roster asks for, the name q2stats knows a player by, the parse of a `rank_player` reply).

**Renderer** (`src/renderer/src/modules/servers/`)

- `ServersView.tsx`, `ServersTabStrip.tsx`, `ServersToolbar.tsx` (header: the kit `PageHeader`), `ServersModeToggle.tsx`,
  `ServerListHeader.tsx`, `ServerListFilterBar.tsx`, `ServerRow.tsx`, `ServersListStatus.tsx` —
  the list.
- `ServerDetailView.tsx` and its `ServerDetailSection.tsx`, `ServerPlayersPanel.tsx`,
  `ServerRulesPanel.tsx` sections.
  The list tab's detail pane is always present (empty state until a server is chosen); a click
  selects, never deselects. The detail pane sits beside the list at `w-80`, and columns hide by list width via `list-grid.ts`. Double-clicking a row joins it (`ServersView` passes `ServerRow` an
  `onActivate` through the same guard as the action bar's Join: valid address, active installation),
  while the persisted scan setting `doubleClickJoins` is on (default; Settings > Servers); with it
  off, a double-click is two selecting clicks.
  The action bar's Join resolves its target against the rows the active tab shows: the filtered list
  on the list tab (a hidden server cannot be joined), the unfiltered matches on the watchlist tab.
  Keyboard, handled on the focused row only (never a window listener, so the filter inputs keep
  their keys): Enter selects an unselected row and joins the selected one through the same guard,
  independent of `doubleClickJoins`; Arrow Up/Down move the selection to the neighbouring visible row
  (no wrap) and focus it; Space only selects.
- `join/useJoinFlow.tsx`, `join/join-flow.ts`, `join/JoinServerButton.tsx` — joining.
- `join/JoinByAddressField.tsx` — the header field that joins a typed `host[:port]` (port defaults
  to 27910) through the same join flow: a scanned row for the address is used whatever the list
  filter shows, so a password-protected server still asks for its password; an unknown address joins
  without one.
- `watchlist/WatchlistPanel.tsx` with `watchlist/useWatchlist.ts`; `useServerScan.ts`,
  `useQuickFilters.ts`, `client.ts`, `list-state.ts`, `list-grid.ts`, `locale/en.json`.
- `useServerRatings.ts` — the opened server's ratings, reported as `off`, `loading`, `ok` or `unavailable` to `ServerPlayersPanel.tsx`.

## Persisted state

`persisted.ts` stores the `servers` slot of state.json; every collection is parsed forgivingly
(a bad row costs only itself) and every address is re-validated and normalised.

- `sources` — master sources, deduplicated by id; seeded with the shipped default when absent.
- `favourites`, `manualServers`, `history` — keyed by normalised address; history is capped.
- `scan` — concurrency, timeout, retries, min spacing, auto-scan-on-open, auto-refresh,
  `ratingsLookup` (q2stats ratings, on by default); each knob falls back to its own default.
- `listSort` — the chosen sort, `null` for the default order.
- `watchlist` — entries keyed by id.
- `quickFilters` — named filters, unique by lower-cased name, capped. Criteria include the ping limit; entries saved before it load as Any. Mod and map criteria are sets (any-of); a legacy scalar loads as a set of one; the unknown-mod token is `''`. The location criterion is a set of tokens (`region:<code>`, `country:<ISO2>`, `lan`, `unknown`; a region token covers its countries); entries saved before it load as Any.

## Handlers

`SERVERS_HANDLERS`:

- `overviewRead` — scanning flag, known server count, last scan time.
- `sourcesList` — the master sources in order.
- `sourcesAdd` — adds a source; refuses an invalid or duplicate address.
- `sourcesRemove` — removes a source by id.
- `sourcesUpdate` — edits a source's address or enabled flag.
- `sourcesReorder` — applies a full permutation of source ids.
- `favouritesAdd` — adds a favourite.
- `favouritesRemove` — removes a favourite.
- `historyRead` — the connection history, newest first (main alone appends).
- `scanStart` — starts a scan; refused while one runs. Scopes: all, favourites, one server, or `addresses` (the servers the filter shows; an address the launcher does not know is refused, and in LAN mode only known rows are re-queried — no discovery, nothing cleared).
- `scanRead` — snapshot of scan state and every last-known row.
- `scanGetSettings` — the persisted scan settings.
- `scanPatchSettings` — validates and persists a settings patch.
- `scanSetViewActive` — tells main whether the view is visible (gates auto-refresh).
- `listGetSort` — the persisted sort or `null`.
- `listSetSort` — persists a sort, or clears it with `null`.
- `detailRead` — one server's row plus its last `serverinfo`.
- `scanSetMode` — switches online and LAN lists (in memory, default online).
- `quickFiltersList` — the saved quick filters.
- `quickFiltersSave` — saves a filter; returns the list or a refusal key.
- `quickFiltersRename` — renames a filter; returns the list or a refusal key.
- `quickFiltersRemove` — removes a filter (idempotent).
- `ratingsRead` — q2stats ratings of a roster's names for one kind (1v1 or team), keyed by the name as sent, `null` for an unranked player; `unavailable` if any lookup fails, `disabled` without a request while the `ratingsLookup` setting is off. Answers are cached 5 minutes per kind and q2stats name, failures never.

`SERVERS_WATCHLIST_HANDLERS`:

- `read` — entries with their computed statuses.
- `add` — adds an entry (exact, substring or regex).
- `update` — edits an entry's name and mode.
- `remove` — removes an entry.
- `recheck` — re-evaluates the entries against the known rows. Its single-server round always queries the online list, whatever the browser's Online/LAN mode (only online rounds feed the watchlist).

Events: `SERVERS_EVENTS` pushes `scanChanged`, `scanServer` (one row per result) and
`watchlistChanged`.

## External inputs

- Network: UDP `query` to UDP master sources (reply collected until a quiet period); HTTP GET of
  q2servers-style lists (`?raw=1`/`?raw=2`) with a time and size cap; UDP `info`/`status` queries
  to each game server; UDP broadcast on every usable IPv4 interface (port 27910) in LAN mode.
- Network: HTTPS GET to q2stats.com (`/.netlify/functions/elo?type=<kind>&rank_player=<name>`), carrying the names of the players on the opened server; at most 4 at once, 5 s and 64 KiB each, no retry.
- Files: state.json (the `servers` slot) and the bundled GeoIP database (read-only, loaded on the first public address).
- Harness: `Q2L_UI_GEO_ADDRESSES` (comma list of `127.0.0.1:<port>=<public IPv4>`, harness gate required) makes the location lookup use that IPv4 for a loopback fixture server; nothing else changes.
- Harness: `Q2L_UI_Q2STATS_BASE` (a `127.0.0.1` origin, harness gate required) is where ratings are looked up instead of q2stats.com; under the gate without a valid one, no rating request is sent at all.
- Engine processes: none read; joining hands `+connect <address>` to the game launch, with the
  address re-validated in main. A join passes no mod, never the saved one: the game switches mod on connect.

## Limitations

- LAN discovery is IPv4 broadcast only; a machine without a usable interface reports a typed
  error instead of an empty list.
- One scan at a time; a start during a scan is refused, not queued.
- A status reply carries no observers, so observers count as players: a duel with spectators shows team ratings.
- A roster of more than 32 distinct names gets its first 32 looked up and a dash for the rest.
- Bots are looked up like players (the bot flag is an estimate), so every row shows a rating or a dash.
- No server data is persisted beyond the address collections — rows are rebuilt by scanning.
- History is append-only from main and capped; there is no import or export of the lists.
- The servers body is a tab panel only while the watchlist tab strip shows; otherwise a plain container, so no aria-labelledby dangles.
