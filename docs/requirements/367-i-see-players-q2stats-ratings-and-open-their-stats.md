---
id: 367
title: I see players' q2stats ratings and open their stats
status: draft # draft -> ready -> in-progress -> done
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

## Plan

## Deliverables

## Model Hints

## Acceptance Tests

## Done
