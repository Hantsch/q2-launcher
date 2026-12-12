---
id: A009
kind: decide
status: closed
story: 382
sprint: S50
holds: story 382 stays draft
assumed: none
created: 2026-12-12
---

# The weapons list is the mod's, not the engine's — which option?

## Context

The engine has no weapons HUD; the list comes from the server mod's status bar recorded in the demo, and the integrated player most likely draws it already. An option can only hide it, and a demo recorded without it has none.

## Task

1. **Hide toggle, default on**: an engine patch drops the recorded list when off; today's view stays. One engine patch, matches this duel mod's layout.
2. **Hide toggle, default off**: same patch; the list disappears for everyone until turned on.
3. **Verify first, no option**: check that the list renders for both test demos; close the story if it does, fix rendering if not.
4. **Client-drawn list for every demo**: not feasible generically (demos carry no inventory); a spike, not this story.

## Evidence

docs/requirements/382-i-can-show-the-weapon-in-the-integrated-player.md

## Answer

3. Verify first, no option
   The user confirmed `hud` exists; it is OpenTDM's server command (g_weapon_hud), recorded into the demo.
