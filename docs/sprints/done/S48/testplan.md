# Sprint S48 — Manual residue

## 352 AC3: no "fix from release check" commit only reformats docs

- **Why it cannot be automated:** it is a property of the next sprint's commit history, which does not exist yet.
- **Preparation:** after S49's release check, run `git log --oneline` over S49's commits.
- **Steps:** look for any `S49: fix from release check` commit whose diff touches only `docs/**` formatting.
- **Expected:** none.
