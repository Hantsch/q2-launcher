<!-- ai-scrum: created once by /ai-scrum:setup — the notes below belong to the project, setup never rewrites this file -->

# Friction log

What cost a finished run time, forced a guess or a workaround in the setup, and would cost the
next run too. A note is a finished run's answer to "did anything in the setup cost time, force a
guess or a workaround?", written only when the next run would hit it too.

Format, one line per note, newest last:

```
- YYYY-MM-DD · /<command> · <story, sprint or -> · <what cost time> → <what would have avoided it>[ · cause: project|tech-rules|workflow]
```

Example:

```
- 2026-01-15 · /build · 042 · the verify command was not in the profile, found it by trial → name it under `verify:` · cause: project
```

Rules:

- At most 3 notes per run; inside `/sprint` 3 for the whole run. Nothing to note: nothing written.
- Commands only append; they never change or delete a line.
- `cause` is optional and says where the cause lives: `project`, `tech-rules` or `workflow`.
- Not here: a bug in the product (a fix or a story), a failing test of the story (the build fixes
  it), a decision for the user (a card).
- A subagent never writes here; only the orchestrator does.

## Notes

- 2026-12-13 · /sprint · S50 · local Node 22.14 against the Node 24 pin: jsdom vitest and `check:runner` refuse, every agent and the gate ran through Electron's Node → install Node 24.22.1 locally (story 385) · cause: project
- 2026-12-13 · /sprint · S50 · no Docker and no cached shareware data: five stories (373, 377, 379, 380, 382) blocked on the engine lane → check the engine lane's needs at sprint start and ask then · cause: workflow
- 2026-12-13 · /build · S50 · `e2e-story`'s `--affected {files}` reads flow names, not file paths → name the flows (`{test}`) in the profile's `e2e-story` · cause: project
- 2026-12-13 · /build · S50 · plans refined before 371 named files 371 removed (`playback-mode-store.ts`) → pass the earlier stories' removals to later build prompts · cause: workflow
- 2026-12-13 · /build · S50 · build agents wrote CRLF files twice in an LF repo → state LF in the build prompt · cause: workflow
- 2026-12-13 · /sprint · S51 · `verify:release` now exits 3 for UNVERIFIED (story 388), but `/release-check` treats any non-zero `release-verify` exit as a failed step → let the release check map a documented UNVERIFIED exit code to its UNVERIFIED verdict · cause: workflow
- 2026-12-13 · /sprint · S51 · parallel build agents each took "the next free card id" and both wrote A023 → have the orchestrator hand each build agent its card id range up front · cause: workflow
