---
description: Runs a sprint (sprints/SNN/sprint.md) autonomously — branch, the release branch merged in, refine + build every story with its acceptance tests, one commit per story, a timed regression gate on the core journeys, the review doc, then — from stage stable on — the release check on the merge of the final commit.
argument-hint: <sprint-id> [unattended]
model: sonnet
effort: medium
---

<!-- ai-scrum:managed 4.21.0 - plugin-owned, written by /ai-scrum:setup. Do not edit:
     setup diffs this file on update and asks before replacing it. Project facts go in .claude/ai-scrum.md. -->

Run sprint **$1**.

## Project profile

Read `.claude/ai-scrum.md` first — paths, verify commands, branching, auto-commit,
acceptance policy, `changelog-path`, `stage` and `core-journeys`, the `## Release` keys (`release-branch`, `release-verify`,
`changelog-style`, `commit-style`) and doc language come from there. If it is missing, stop
and say: run `/ai-scrum:setup` first. Below, `<sprints>` and `<requirements>` mean the
corresponding paths from the profile, and `<asks>` means `asks-path`, the cards folder — a
profile without that key uses `docs/asks`. `<friction>` means `friction-path`, the friction notes file — a profile without that key uses `docs/friction.md`.

## Core principle

You are the sprint orchestrator. The sprint runs **largely autonomously**: no stops for
small things, no question on every detail decision.

**Exception — deliberately open decisions belong to the user.** Whatever a story lists under
`## Open Questions` was left open on purpose — **never** decided by an agent. You (the
orchestrator) resolve those, bundled, via `AskUserQuestion` in the clarification round
(phase 1a) and in the follow-up after refine. Subagents cannot reach the user — that is why
every user question goes through you. With `$2` = `unattended` nobody is asked: see
`## Unattended mode`.

All **other** detail decisions are made by the agents themselves, **verified against the
spec** (story file, roadmap + the concept it links for the milestone, guardrails in
`CLAUDE.md`) and written down — in the story under `## Decisions (Sprint)` or in the Done
section. Only a real blocker that only the user can resolve, and that surfaces in the build
phase, stops the **affected story** (not the sprint) — it is marked as blocked and the rest
continues.

All state lives in files (`sprint.md`, story files, commits) — after a context reset
`/sprint $1` is **resumable** and continues at the first open spot.

## Unattended mode

`$2` = `unattended` switches it on for this run: no profile key, nothing persisted, and a resume
needs the word again. Without it everything in this command runs exactly as written elsewhere.
In this mode **no `AskUserQuestion` is called anywhere**. What the attended run asks, the run
decides or parks as follows. A question is **critical** by the list in `## Critical questions` of
`.claude/commands/refine.md`, and its line in `## Open Questions` carries ` (critical)` right
before its card id (`- <question> (critical) → A007`).

- **Precondition 3:** foreign uncommitted changes → abort with a report, no question.
- **Phase 1a, an open question without ` (critical)`:** its card (written first if missing) gets
  `holds: nothing` and `assumed: 1` and stays `open`. The story gets
  `- Assumption (sprint): <question>: <option 1 label>` under `## Decisions (Sprint)`, and the
  entry is marked `~~…~~ assumed → Decisions (Sprint)`.
- **Phase 1a, a ` (critical)` question:** its card gets `holds: story <id> is blocked`, the
  story's line in `sprint.md` gets `(blocked: critical question → A0xx)`, and the story is
  skipped. The other stories go on.
- **Phase 1b prompt, one more deviation:** it carries the critical list (point the agent at
  `## Critical questions` in `.claude/commands/refine.md` and put the list into the prompt). A
  new question on it → written with ` (critical)`, status stays `draft`, return
  `BLOCKED: user question`. Every other decision that would belong to the user the agent takes
  itself, as `- Assumption (sprint): <question>: <option> — <reason>` in
  `## Decisions (Sprint)`, and lists in its return as `Assumed: <question>: <option>`, one per
  line. A second hard D is no split question: keep one hard, mark the other default, record why.
  For every `Assumed:` line you write one `decide` card (`holds: nothing`, `assumed: 1`, the taken
  option as option 1) and append ` → A0xx` to the story's Decisions line — refine agents write
  no cards.
- **Follow-up after `BLOCKED: user question`:** a critical question → blocked as in phase 1a; a
  non-critical one → assumed as in phase 1a, then the one extra refine round as always.
- **Phase 3 step 1:** `review.md` gets a section **Assumptions**, one line each
  `<story> · <question>: <option> → A0xx`, from the `Assumption (sprint)` lines of the sprint's
  stories.
- **Phase 4 step 4 and the NO or UNVERIFIED card:** unchanged — the run still repairs a red code
  step at most twice, and its card is `do` or `decide`.
- **Closing the run, a late result that contradicts the gate verdict:** not reopened (that is the
  recommendation). The late line says so in one line, and an uncommitted `look` card names both
  verdicts (`holds: nothing`). Never a commit: one after phase 4 would move `HEAD` off the tree the
  release check judged.

## Cards — what waits on the user

What needs the user exists only as a **card**: one small file in `<asks>` (`<asks>/README.md`
shows one). `review.md`, `testplan.md`, the roadmap and your reports name a card by its id
(`→ A007`); none of them carries the request itself.

- **The file** is `<asks>/<id>-<slug>.md`. The id is `A` plus three digits, one above the
  highest in `<asks>/` and `<asks>/done/` together (`A001` first). Frontmatter: `id`, `kind`
  (`decide` | `do` | `look`), `status: open`, `story` (the id, or `none`), `sprint: $1`,
  `holds` (`nothing`, or one line saying what waits for the answer), `assumed: none`, `created`
  (the date). Body under fixed English headings, the text in `doc-language`: `# <title>` in one
  line, `## Context` in at most three sentences, `## Task`, `## Evidence` (paths to screenshots
  or logs, one per line, or `none`) and `## Answer`, left empty — it is the user's.
- **`## Task` has a fixed shape**, because tools read the card too. `decide`: the options as a
  numbered list, each `1. **Label**: explanation` — the label a short name, the explanation
  what it brings and what it costs — and option 1 is the recommendation. `do` and `look`: the
  numbered steps, then one line `Expect: <what the user should see when it worked>`, never as
  a step of its own. `Expect:` stays English.
- **What becomes a card here:**

  | When | Card |
  | --- | --- |
  | an open question of a `draft` story (phase 1a, the follow-up of 1b) | `decide` · `holds: story <id> stays draft` |
  | a blocked story (phases 1b, 2) | `decide` · `holds: story <id> is blocked` |
  | a `manual residue` criterion (phase 2 — the build agent writes it, `build.md` step 7b) | `look` or `do` · `holds: nothing` |
  | the reviewed sprint (phase 3): the merge into `branch-base`, or the push | `do` · `holds: nothing` |
  | a solution review of phase 4 that changes the profile, assumed a decision or commissions a specialist | `do` · `holds: nothing` |
  | `releasable: NO` or `UNVERIFIED` (phase 4) | `do` or `decide`, titled with the verdict · `holds: nothing` |

- **You write them, never a parallel agent** — two refine agents would hand out the same id.
  Build agents run one after another and write their own.
- **One card per matter.** A line that already names its card gets no second one (resume), and
  an open card for the same matter is updated instead of doubled.
- **An answered card** has `status: answered` and the answer under `## Answer`: its first line
  is the choice — the option's number and label (`1. CSV only`) for a `decide`, `Done` for a
  `do` or `look` — every further line a note, and an answer in neither shape is free text. Act
  on it (phase 1a), then close it: `status: closed`, and `git mv` the file to `<asks>/done/` (a
  card that was never committed: a plain move). An answer given in the chat is written into the
  card's `## Answer` first, in that shape, and handled the same way.
- **Unattended** (`## Unattended mode`): a question's card is `holds: nothing`, `assumed: 1`
  and stays open; only a critical question holds its story.
- **`holds` changes nothing about the run.** Only an open question and a block hold work, exactly as
  before there were cards: the story stays `draft` or blocked. Every other card is `holds: nothing` — the
  sprint goes on, and the card tells the user what was left out or assumed.

## Status lines — what the user gets while the run is silent

The user sits in the chat and sees only your text. A foreground `Agent` call shows them
nothing until it returns, a story build is 10–60 minutes of exactly that, and a healthy run
looks the same as a dead one. So every step that can take longer than about three minutes is
framed by two lines of yours. They are part of this command, not chatter: an output style may
shorten their wording or change their language, never drop them.

- **Before the step**, one line of facts, not reassurance: what starts and how many are left,
  the clock, how long the last step of its kind took, the file to watch, and the escape —
  `Build 107 (2/4) · started 09:52 · 106 took 12 min · watch docs/sprints/S22/progress.md ·
  Esc + /sprint S22 resumes`. The clock is never typed: it is the output of the `Bash` call
  that appends the step's line to `<sprints>/$1/progress.md` in the same command, exactly like
  the trail rule in `build.md` — `- <shell timestamp> · 107 · build · started` for a story,
  `· refine · 106 107 108 109 · started` for the refine round (every id spelled out, never a
  range such as `106-109`: the scrum cockpit reads the ids). The regression gate's lines
  (`· gate · e2e-core · started`, `· gate · e2e-core · 7 min · done`) are written by its
  runner, not by you. **Phase 4 writes its lines elsewhere**: by then `progress.md` is
  committed in `<sprints>/done/$1/`, and a line appended after the review commit would leave the
  working tree dirty — the next `/sprint` refuses to start on it, or the line slips into someone
  else's commit. Its trail is `<trail>` = `$(git rev-parse --git-common-dir)/ai-scrum/trail.md`,
  inside `.git`, never tracked (`mkdir -p` its folder): `- <ts> · $1 · roadmap-check · started`,
  `- <ts> · $1 · roadmap-check · done`, the same pair for `solution-architect` where phase 4
  starts one, and the release check's own two lines (its F4 and F6).
  Every phase-4 step writes both its `started` and its `done` line — that is how anyone watching
  (the scrum cockpit, you on resume) tells a running step from a finished one. The last duration comes from the trail (the previous story's `build ·
  started` and `story · done` lines) or from the previous sprint's `## Regression gate` record;
  for the first of a kind write `first one, no estimate` — never a guess.
- **After the step**, one line: result, elapsed, commit — `107 done · 16 min · 0a99dce · 2/4`.
- **The first line of the sprint** (phase 0) names the shape once: `Refine (parallel, ~10 min)
  → Build 4 stories (one after another, 10–20 min each, silent while they run) → Regression
  gate (core journeys, budget 10 min, in the background) → Review → Releasable
  (roadmap check, a solution review when the check asks for one, then — from stage stable on —
  the release check on the merge with main, in the background) ·
  next release from here: 1.4.0 (minor) · progress: docs/sprints/S22/progress.md`.

Nothing else goes between delegations — no summary of what an agent did, that costs context —
but these lines are not optional, and `Now building story 107.` does not satisfy them: no
clock, no estimate, no file.

**When the user asks whether it hangs** ("status?", "hängt das?", "machst du noch was?" — the
message reaches you when the current call returns), answer in at most five lines and start
nothing new in that turn:

1. the current step and its start time · elapsed of expected;
2. the last line of `<sprints>/$1/progress.md` with its timestamp (`tail -n 1`) — in phase 4
   the last line of `<trail>` — or for a gate suite the last three lines of its log;
3. background tasks alive (`<id> <command> since HH:MM`) or `none`;
4. what you are waiting for and when you expect it;
5. the escape: `Esc, then /sprint $1 — it resumes at the first open spot`.

"It is running, not hung" without those numbers is not an answer — a hung process also runs,
and the user asked because the numbers were missing. If the last trail or log line is older
than 15 minutes and you cannot name the reason, say that in those words; it is the user's cue
to intervene. A status question is never a reason to relaunch or re-verify anything. Derive
the state from `git status`, the trail and `sprint.md`, never from memory — an orchestrator
that "knew" its agent had stopped while it was still editing the tree has happened.

## Precondition

1. Open `<sprints>/$1/sprint.md`. If it does not exist, look in
   `<sprints>/done/$1/sprint.md` — a finished sprint lives there (phase 3 step 6), and step 2
   decides what happens to it. If neither exists: abort and point at
   `<sprints>/_TEMPLATE/sprint.md`.
2. Sprint status: `planned` → start normally. `in-progress` → **resume** (skip finished
   stories, continue at the first open spot). `done` → abort — unless every commit after
   the sprint's review commit on the work branch is one of phase 4's own (roadmap check, fix
   from the release check, merge of the release branch — `## Commit subjects`): then phase 4
   was interrupted or is asked again, and only phase 4 runs, from step 1.
3. `git status` must be clean. Foreign uncommitted changes → abort and ask the user. An
   uncommitted card under `<asks>` is not foreign — phase 4 and `/release-check` write the
   release card without a commit — and rides in this run's next commit that adds everything. So
   does an uncommitted file under `<intake>` (`intake-path`, a profile without the key uses
   `docs/intake`) or an uncommitted `<friction>` file: a bridge writes the ideas that reach the project there, between sprints.
4. **The work branch.** `sprint-branch: true` (also when the key is missing) → the sprint
   works on its own branch, named after `sprint-branch-pattern`, cut from `branch-base`.
   `sprint-branch: false` → the work branch **is** `branch-base`: no branch is cut and every
   commit of this command lands there. In that mode `branch-base` must not be listed in
   `protected-branches` — if it is, abort and say: either set `sprint-branch: true` or take
   the branch out of `protected-branches`. Below, "the work branch" means whichever applies.

## Commit subjects

Every commit this command makes has one of these subjects. `commit-style` in the profile picks
the column; missing means `plain`. `conventional` exists because a release script that derives
the bump from Conventional-Commit types reads `042: …` as a plain commit — patch — so a sprint of
features ships as a patch release, and a sprint of tests and docs cuts a release nobody wanted.

| Commit | `plain` | `conventional` |
| --- | --- | --- |
| sprint start (phase 0) | `$1: sprint started` | `docs($1): sprint started` |
| release branch merged in (phases 0, 4) | `$1: merge origin/<release-branch>` | `chore($1): merge origin/<release-branch>` |
| story done (phase 2) | `042: <message>` | `<change type>(042): <message>` |
| story blocked (phase 2) | `WIP 042: blocked — <reason>` | `chore(042): WIP blocked — <reason>` |
| gate fix (phase 2b) | `042: fix regression from sprint gate` | `<the story's change type>(042): fix regression from sprint gate` |
| review (phase 3) | `$1: sprint review + roadmap` | `docs($1): sprint review + roadmap` |
| roadmap check (phase 4) | `$1: roadmap check` | `docs($1): roadmap check` |
| release check fix (phase 4) | `$1: fix from release check` | `<type by what it changes>($1): fix from release check` |

The change type is the `Change type:` line `/build` writes into the story's `## Done` (`feat`,
`fix`, `perf`, `refactor`, `test`, `docs`, `build`, `ci`, `chore`; `feat!` for a breaking
change). Only `feat`, `fix` and `perf` release anything; a story that changes nothing for the
user is never typed `feat` or `fix`. When looking a commit up — resume, phase 4's own commits, the
gate repair's attribution — accept **both** columns and the older `$1: fix from release verification`,
because a project can switch style between sprints:
`git log -E --format=%h -1 --grep="^(docs\($1\)|$1): sprint started"`.

## Phase 0 — Setup

1. **Mark the sprint as running where everyone looks — on `branch-base`, before the branch
   exists.** With the sprint `planned`: check out `branch-base`, set `status: in-progress` and
   the `branch:` line in `sprint.md` (the work branch: the name the sprint branch is about to
   get, from `sprint-branch-pattern`, or `branch-base` itself with `sprint-branch: false`), and
   commit exactly that one file with the sprint-start subject (`## Commit subjects`). With a sprint branch this is the one
   commit this command makes outside it, and it is allowed even when `branch-base` is listed in
   `protected-branches`: it touches nothing but `sprint.md`, and it is what lets anyone on the
   base branch see that the sprint is under way and on which branch. Never push it.
2. **The sprint's base** is that start commit — `<sprint-base>` below, found again on resume
   with the lookup from `## Commit subjects`. Every "the sprint's commits"
   in this command is `<sprint-base>..HEAD`, in both modes.
3. With `sprint-branch: true`: create and check out the sprint branch from `branch-base`, named
   after `sprint-branch-pattern` (e.g. `sprint/$1`). On resume (`in-progress`) the start commit
   already exists and nothing is committed on `branch-base` again: check the branch out, or
   create it now if the run died between the two steps. With `sprint-branch: false`: stay on
   `branch-base` (on resume, check it out); there is nothing to cut.
4. **Bring the release branch in, before any story writes a line.** Read
   `.claude/commands/release-check.md` and run its part **B** (base: seconds, nothing installed,
   nothing run) yourself, on the work branch. A release on `release-branch` leaves a commit there
   that nothing brings back — the bot's version bump and promoted notes. A sprint that starts
   without it plans a version that is already tagged and files its notes under the version that
   is already shipped; measured: six stories' notes written into a released `## 1.1.0`, and
   `releasable: yes` twice on a branch whose PR then went red on exactly that.
   - **B2 found commits, B3 no conflict** → merge them into the work branch:
     `git merge --no-edit -m "<merge subject from ## Commit subjects>" origin/<release-branch>`.
     This is the one merge this command makes (see Rules): only from the release branch, only
     into the work branch (never into a `protected-branches` entry — with a sprint branch the
     merge rides into `branch-base` when the user merges the sprint), only without a conflict,
     never pushed. Say it in one line: `Merged origin/main into dev: b492451 chore(release): 1.1.1`.
   - **A conflict** → stop before phase 1; the sprint stays `in-progress`:
     `Stopped: origin/<release-branch> conflicts with <work branch> in <files> — merge it yourself
     and resolve them, then /sprint $1 resumes here.` A conflict is the user's to resolve.
   - **No remote, a failed fetch, `release-branch: none`** → one line saying so, and go on; phase
     4 reports what it could not check.
   - **B4 and B5 after the merge** go into the next step's first line: the planned next release,
     and a notes problem (the open block missing, a published section changed) as a warning — not
     a stop: the sprint's stories are what fill the open block. A published section that was
     *already* changed on the release branch is not this sprint's to repair; name it, leave it.
   - **B7's record line** too — how the earlier verdicts fared on GitHub. A **missed** one (the
     last sprint said `releasable: yes`, then a PR or release went red) is said loudly here, goes
     into this sprint's `review.md` under findings with its ready-made incident row, and into the
     final report. It does not stop the sprint: it is evidence that the check has a gap, and the
     gap is closed in the plugin, not here.
5. **Say what the run looks like from the outside** — the first-line status from
   `## Status lines`: the phases with their shape and rough length, the next release from step
   4, and the progress file `<sprints>/$1/progress.md`.

## Phase 1a — Clarification round (orchestrator ↔ user)

Before any refine agent starts:

**Answered cards first** (`## Cards`) — on every start of this command, a resume into a later
phase included: every card in `<asks>` with `status: answered` whose `sprint` is `$1` or whose
`story` is in the sprint list is acted on and closed before anything is asked or continued. A
decision — the chosen option with its note — is recorded exactly as step 3 records an answer.
Feedback (free text, or a note under `Done`) is a fix in the
story it names while that story is still open in this sprint — written into the story as a
`(User)` line for its refine or build — otherwise a story draft
(`<requirements>/_TEMPLATE.md`, `status: draft`) that the review links under its findings.

1. From every story in the sprint list with status `draft`, read `## Open Questions`. Skip
   entries already marked as answered (resume). If any are open, say so in one line before
   asking — `3 open questions in 114, 116 block the start; the run continues once they are
   answered` — because a sprint started before leaving the desk waits here until someone comes
   back (measured: a sprint started at 17:14 asked at 17:27 and got its answers at 05:50 the
   next morning). Open questions are best resolved in planning, with `/refine`, before
   `/sprint` is called; this round exists for the ones that slipped through. Every entry you
   are about to ask (step 2) that names no card yet gets one first (`decide`,
   `holds: story <id> stays draft`), its id at the end of the entry's line — the question is
   then visible outside this chat while the run waits.
2. Unattended: nothing is asked, see `## Unattended mode`. Otherwise, if open entries exist: put them to the user **bundled** via `AskUserQuestion` (max. 4
   questions per call, as many calls as needed). Per question: one sentence of story
   context, sensible answer options derived from spec/concept doc, one marked as
   recommended. Do NOT ask questions the story explicitly defers to refine, or pure
   balancing placeholders — those belong to the agents.
3. Write each answer into the affected story immediately: under `## Decisions (Sprint)` as
   `- **(User)** <short form of the question>: <decision>`, and mark the entry under
   `## Open Questions` as `~~…~~ answered → Decisions (Sprint)`. Then write the answer into
   the card's `## Answer` — the option's number and label in the first line, what the user
   added below it — and close the card.
4. Phase 1b starts only once every question asked has been answered and recorded.

## Phase 1b — Refine (all stories, in parallel)

For every story in the sprint list whose requirement is still `draft`, ONE fresh `Agent`
(`subagent_type: "general-purpose"`, **`model: "opus"`**, **`run_in_background: false`**) —
all calls in ONE message. Several foreground calls in one message run concurrently *and*
block until all of them have returned, which is exactly what this phase wants; backgrounding
them instead buys nothing and costs you the completion notifications. The status line before
it (`## Status lines`) counts the stories; exactly that many `Agent` calls follow **in this
same message**. One call per message is not parallel — measured: four refines one after
another, 20 minutes instead of seven. If you notice that the first refine has returned and the
others were never started, say so in one line and issue every remaining call in one message.
Prompt (self-contained, the agent does not know this session):

- Read the refine procedure — the file is
  `.claude/commands/refine.md` — and refine story **<id>** exactly along those
  steps, with the following **sprint deviations**:
  - **No questions to the user** (you cannot reach them). The deliberately open decisions
    are already answered under `## Decisions (Sprint)`, marked `(User)` — they are
    **binding** and are not re-decided or reinterpreted.
  - **No cards.** Do not write, read or close a card: you run next to other refine agents,
    and two of you would hand out the same id. An open question stays in `## Open Questions`;
    the orchestrator writes its card.
  - All **other** detail questions you decide yourself: against acceptance criteria, linked
    stories, the roadmap plus the concept linked for the milestone, and the guardrails in
    `CLAUDE.md` + the profile's context files. Document every decision with a one-sentence
    reason in the story under `## Decisions (Sprint)` (without the `(User)` marker).
  - **Triage "trivial":** do not wait for GO, do not implement anything directly — even
    trivial stories get a minimal plan + 1 deliverable and `status: ready`, so the build
    phase works uniformly.
  - **Tier budget, as in `refine.md`:** at most one `deliverable-hard` per story; the review
    line is `Review: → default` unless you can name the plausible wrong implementation that
    would pass the tests and a default review — then `Review: → story-review-hard`, which
    adds a second review pass, it does not replace the first. A story that seems to need two
    hard Ds is cut too big: put the split proposal into `## Open Questions`, leave `draft`
    and return `BLOCKED: user question`.
  - If you hit a **new** decision that belongs to the user (design direction, a
    contradiction in the spec, a missing factual basis): leave status `draft`, phrase the
    question precisely with answer options in `## Open Questions`, and return
    `BLOCKED: user question`.
- Return: `ready` or `BLOCKED: <reason>` + max. 5 lines of plan essence + the list of
  decisions taken + one line `tiers: D <n> / hard <h> · review default[+hard]`.

**Follow-up:** if a story came back with `BLOCKED: user question`, put the new questions to
the user (as in phase 1a), record the answers and start exactly ONE more refine round for
those stories. Stories still blocked afterwards are marked in their `sprint.md` line
(`(blocked: <reason>)`) — they are skipped in phase 2. The line names the card too
(`→ A007`): the one of the question that is still open, or — for a block that is no open
question — a `decide` card of its own (`## Cards`: the context is the reason, the options are
the ways out, the one you recommend first).

**Then one line of tiers**, from the refine returns, before the first build starts —
`Tiers: 114 D5/hard 1 · review default+hard — 115 D6/hard 1 · review default — …`. It is not
a question and needs no answer; it is the moment the user can still stop the run if the
budget looks wrong, and it is what the tier record in phase 3 is compared against.

## Phase 2 — Build (all stories, sequentially in list order)

For every `ready` story ONE fresh `Agent` (`subagent_type: "general-purpose"`,
**`model: "sonnet"`**, **`run_in_background: false`**) — strictly one after another (later
stories build on earlier ones). Both parameters are written out on purpose: an unset `model`
inherits the *session* model rather than this command's frontmatter and re-tiers the entire
agent tree below it, and an unset `run_in_background` means **background**, which for a
story-long build is a coin flip on whether you ever hear back. Do **not** escalate the tier
on your own — the hard tier is chosen per deliverable inside `/build`, from `## Model Hints`.
Before every build `Agent` call the status line with its `build · started` trail append, after
it returns the closing line, before the commit (`## Status lines`). Prompt (self-contained):

- Read the build procedure — the file is
  `.claude/commands/build.md` — and implement story **<id>** exactly along it:
  delegate deliverables one by one to fresh agents, honour `## Model Hints` (hard tier only
  where marked), verification with the commands from `.claude/ai-scrum.md`, clean-agent
  review over the diff, fill the Done section. **Sprint deviations:**
  - **No questions to the user.** Make decisions during implementation yourself, verify them
    against plan + acceptance criteria and document them in the Done section under
    "Decisions".
  - On a real blocker (plan has gaps, review-fix cycles exhausted, red tests you cannot
    fix): leave status `in-progress`, document the blocker honestly in the story file and
    return `BLOCKED: <reason>`. QA rules apply without exception — never weaken tests to go
    green.
  - Do not commit (the orchestrator does that).
  - **Cards:** the `manual residue` cards of `build.md` step 7b carry `sprint: $1`. A blocker
    is not yours to turn into a card — return `BLOCKED`, the orchestrator writes it.
  - **Narrow gate only.** Verify with step 5 of `build.md` as written — `test-story` /
    `e2e-story` where the profile sets them. Skip step 6b and the closing line of step 11:
    the regression gate is the sprint's, and runs once after the last story.
  - **Progress file:** `<sprints>/$1/progress.md` (spell out the resolved path; the file is
    created by the first append). Apply the "Progress trail" rule from `build.md`'s
    `## Delegation rules` for every deliverable, the verification, each review cycle and the
    story's end (`<id> · story · done` as the last command before returning): one shell
    command per `started`/`done`/`blocked` event, the timestamp produced by the shell inside
    that same command, never typed. It costs almost nothing and it is the only thing that
    tells the user a long build is alive — they watch that file, where a running agent and a
    dead one look identical the moment the lines stop.
- Return: `done` or `BLOCKED: <reason>`, the commit message from the Done section, changed
  files, findings/decisions as bullet points, and the `tiers:` line from the Done section
  verbatim (`tiers: D <n> / hard <h> · review default[+hard] · cycles <c> · agents <a>`) —
  **at most 20 lines**, no diffs and no pasted file contents. Everything it returns stays in
  your context for the rest of the sprint.

**After each story YOU commit** — but only if `auto-commit-per-story: true` in the profile,
and only on the work branch (never push, never on a `protected-branches` entry). If it is
`false`, leave the changes staged-free and tell the user at the end which commits to make.

- Story `done`: tick the checkbox in `sprint.md`, then `git add -A` and commit with the
  prepared message, its subject per `## Commit subjects` (`042: finish team-based combat`, or
  `feat(042): finish team-based combat` with `commit-style: conventional` — the type is the
  story's `Change type:` line; a prepared prefix that disagrees with it is corrected to it).
- Either way, glance at the new lines in `<sprints>/$1/progress.md`: timestamps must be
  monotonic and none may be later than `date`/`Get-Date` says now. If they are not, the build
  agent typed them instead of running the trail command — note that under findings for
  `review.md` (phase 3) so it is visible, and do not repair the lines by hand.
- Story `BLOCKED`: commit the partial changes with the blocked subject (`## Commit subjects`) so they do
  not bleed into the next story's diff; mark the story in `sprint.md`. If a later story
  depends on the blocked one, skip it too (with a note) instead of building on a broken base.
  Before that commit, write the story's `decide` card (`## Cards`: the context is the blocker,
  the options are the ways out — typically refine it again with the gap named, split it, drop
  it — the one you recommend first), so it rides in the commit, and name it on the story's
  `sprint.md` line (`→ A007`).
- **Anything else is a failed agent, not a pause.** A return that is neither `done` nor
  `BLOCKED` — a status sentence ("waiting for D2", "sent a nudge to the D8 agent"), an API
  error, nothing at all — means the build stopped: it is a subagent, and whatever it said it
  was waiting for will never wake it. Do not `SendMessage` it and do not end your turn. Run
  `git status --short` and `tail -n 5` on the progress file, then dispatch ONE fresh foreground
  build `Agent` for the same story with the same prompt plus the note that partial edits may
  already exist. A second such return is `BLOCKED`. A rate-limit message instead (`429`,
  "session limit", a reset time) ends the run: print the reset time and the resume instruction
  (`/sprint $1` after it), commit nothing, stop.

## Phase 2b — Regression gate (mandatory, after the last story, before the review)

Every story passed its own narrow gate; this is where they run **together** — once, on the
finished work branch. The gate answers one question: do the product's core journeys still work
with all of the sprint's stories in? It is not the run of every flow. That one belongs to the
release prep, which the user starts before a release (`/release-prep`, tech-rules), and never
to the end of a sprint. Measured before this rule: a sprint end of 70 minutes — 4 for the unit
suite, 16 for the one full flow run, 48 for a repair agent that re-ran whole slices ten times,
most of them for load-sensitive flows no story had touched — and, over nine sprints of another
repository, two or three regressions that only the full flow run had found. This phase is
still not optional and is not skipped because every story came back green: that is exactly the
state in which a regression between two stories hides.

**What runs**, each if set and not `none`, in this order: `build`, the full `test`, and
`e2e-core` — the flows of the profile's `core-journeys`. Never `e2e` and never `e2e-all`, not
even when `e2e-core` is missing or `none`: then no flow runs here, and the record says `flows:
none — e2e-core not set`.

**You track the time; you do not act on it.** `gate-budget` (profile; missing: 10) is how many
minutes this gate should take. The runner of step 1 writes every step with its minutes into
the progress trail, where the user watches it, and the record of step 6 says `inside budget`
or `over budget`. A gate over its budget is not yours to repair and not a question for the
user: nothing is cut, skipped, shortened or run again because of it, and no card is written.
It is evidence for the solution architect — the roadmap check of phase 4 turns the record into
an advice line, and the architect's review has the test engineer say which tests cost the
time and what to do about them. The runner stops a run only at **twice** the budget: that is a
hang, not a slow suite.

**What is limited is the work after a red result**: one repair, `gate-budget` minutes, and the
runner enforces that deadline with the shell (step 4). Nothing in this phase builds or tests
outside the runner, and nothing adds a run — not you, not an agent, not "one clean run to be
sure". What is not green when the repair's deadline has passed becomes a story for the next
sprint (step 5), not another attempt.

Resume: the result lives in `sprint.md` under `## Regression gate` and is committed with the
review in phase 3. If that section already holds a result and no story or fix commit came
after the commit it names, skip to phase 3.

1. **Write the runner.** `<gate>` = `<system temp>/ai-scrum-gate/<repo folder name>`, outside
   the repository, so nothing of the gate ever shows in `git status` — remove a leftover from an
   earlier run, then `mkdir -p`. Write `<gate>/gate.sh` from this shape (bash; Git Bash on
   Windows). You fill in `<gate>`, the path of the progress file, the two profile values and the
   `step` lines — one per command that is set, in the order above — and change nothing else:

```bash
#!/usr/bin/env bash
# sprint gate runner, generated for <sprint id>; throwaway. It measures every step and writes the trail.
W="<gate>"; P="<sprints>/<sprint id>/progress.md"
BUDGET=$(( <gate-budget> * 60 )); CLEANUP='<e2e-cleanup, or empty for none>'
set -m   # every step is its own process group, so a stop takes everything the step started
trail() { echo "- $(date '+%Y-%m-%d %H:%M:%S') · gate · $1" >> "$P"; }
stop() { # stop <pid>
  [ -r "/proc/$1/winpid" ] && taskkill //F //T //PID "$(cat "/proc/$1/winpid")"   # Git Bash: the Windows process tree
  kill -- "-$1" 2>/dev/null || kill "$1" 2>/dev/null
}
run() { # run <label> <seconds left> <command> - one command, measured, stopped only at its deadline
  local label=$1 left=$2 cmd=$3 t0=$SECONDS pid dog rc min
  if [ "$left" -le 0 ]; then echo "== result · $label · not run"; trail "$label · not run"; return 124; fi
  echo "== step · $label · $(date +%H:%M:%S)"; trail "$label · started"
  rm -f "$W/$label.stopped"
  ( eval "$cmd" ) > "$W/$label.log" 2>&1 & pid=$!
  ( sleep "$left"; : > "$W/$label.stopped"; stop "$pid" ) > /dev/null 2>&1 & dog=$!
  wait "$pid" 2>/dev/null; rc=$?
  { kill -- "-$dog" || kill "$dog"; wait "$dog"; } 2>/dev/null
  min=$(( (SECONDS - t0 + 30) / 60 ))
  if [ -e "$W/$label.stopped" ]; then
    rc=124; echo "== result · $label · stopped · $min min"; trail "$label · $min min · stopped"
    [ -n "$CLEANUP" ] && ( eval "$CLEANUP" ) > /dev/null 2>&1
  elif [ "$rc" -eq 0 ]; then echo "== result · $label · green · $min min"; trail "$label · $min min · done"
  else echo "== result · $label · red (exit=$rc) · $min min"; trail "$label · $min min · red"; fi
  [ "$rc" -ne 0 ] && tail -n 25 "$W/$label.log" | sed 's/^/   | /'
  return "$rc"
}
case "${1:-gate}" in
  gate)  # the sprint's one run: measured against the budget, stopped only at twice the budget
    [ -n "$CLEANUP" ] && ( eval "$CLEANUP" ) > /dev/null 2>&1
    END=$(( SECONDS + 2 * BUDGET )); step() { run "$1" $(( END - SECONDS )) "$2"; }
    step build 'npm run build'
    step test 'npm test'
    step e2e-core 'npm run test:core'
    [ "$SECONDS" -le "$BUDGET" ] && verdict="inside budget" || verdict="over budget"
    echo "== done · $(( (SECONDS + 30) / 60 )) of $(( BUDGET / 60 )) min · $verdict" ;;
  arm)   # starts the repair's clock: one budget, from now
    date +%s > "$W/repair-from"; echo $(( $(date +%s) + BUDGET )) > "$W/repair-until"
    echo "== repair armed · $(date +%H:%M:%S) · $(( BUDGET / 60 )) min"; trail "repair · started" ;;
  rerun) # rerun '<command>': one command of the repair, never past its deadline, at most 9 min a call
    n=$(( $(cat "$W/reruns" 2>/dev/null || echo 0) + 1 )); echo "$n" > "$W/reruns"
    left=$(( $(cat "$W/repair-until" 2>/dev/null || echo 0) - $(date +%s) )); [ "$left" -gt 540 ] && left=540
    run "rerun-$n" "$left" "$2" ;;
  close) # the repair is over: its minutes into the trail
    min=$(( ($(date +%s) - $(cat "$W/repair-from") + 30) / 60 ))
    echo "== repair · $min min"; trail "repair · $min min · done" ;;
esac
```

   The profile's `e2e-cleanup` runs inside it, before the first step and after a stopped one: an
   app or a server a stopped run left behind is what makes the next run fail with `another
   instance is already running`, and that is a collision, not a red test. With `e2e-cleanup:
   none` and a suite that drives a single-instance app or a fixed port, look once for such
   instances yourself and stop them before step 2. Where a step's command starts a program of
   another system (`cmd.exe` from WSL), a stop reaches only this side of it — one more reason
   to have `e2e-cleanup` set there.
2. **Run it yourself, in the background, once.** From your session, never from a subagent — a
   subagent is never told when a background task ends; this session is. In this order:
   - **The status line** (`## Status lines`): `Regression gate · started 14:02 · budget 10 min ·
     last took 7 min · watch <sprints>/$1/progress.md`. The clock comes from `date +%H:%M` in a
     `Bash` call, never typed; the trail lines are the runner's, one when a step starts and
     one when it ends with its minutes. The last duration comes from the previous sprint's
     `## Regression gate` record; without one, `first one, no estimate`.
   - **ONE `Bash` call with `run_in_background: true`**:
     `bash "<gate>/gate.sh" 2>&1 | tee "<gate>/run.log"`. Never as a foreground `Bash`, and
     never a second launch: the runner is the only thing that starts a suite in this phase.
   - **End the turn** with exactly that one task in flight and nothing else pending. This is
     the one sanctioned kind of wait in this command (see Rules): the task's exit notification
     wakes this session. When it arrives, read `grep '^== \|^   | ' "<gate>/run.log"` — the
     step results and the last lines of a red step — never a step log in full; the repair
     agent gets the paths.
3. **Read the result — it stands.**
   - Every step `green`, or red only in tests the list at the profile's `e2e-quarantine` names
     → record it (step 6), go to phase 3.
   - A step `red` → step 4.
   - The last line says `over budget` — the run finished, it only took longer than it should.
     That changes nothing here: every result counts as it is, and the minutes go into the
     record. Say it in the closing status line (`Gate green · 13 of 10 min · over budget — on
     record for the solution architect`) and go on.
   - A step `stopped` or `not run` — the run reached twice its budget. That is not a red test
     either: nothing is repaired, attributed or started again for it. The steps that did
     finish count as they are (a red one still goes to step 4), the record says where it
     stopped, and the review and the final report say `gate incomplete`. It is not a merge
     blocker by itself — an unfinished gate proves nothing either way, and every story's own
     gate was green — and it is the first thing the solution architect is sent to.
4. **Red → one repair, under one budget.** Start its clock with `bash "<gate>/gate.sh" arm` —
   it writes the trail line — and say it in one status line (`Gate red: 3 test files · repair
   started 14:13 · at most 10 min`). Then ONE fresh `Agent` (`model: "sonnet"`,
   `run_in_background: false`) — one for every failure together, never one per test or per
   story — with the red steps' `   | ` lines, the paths of their logs in `<gate>`, the sprint's
   commits (`git log --oneline <sprint-base>..HEAD`), the folder of the story files, the
   profile's `e2e-story` template and these rules, word for word:
   - **Every command that builds or tests goes through the runner**:
     `bash "<gate>/gate.sh" rerun '<command>'`, with `timeout: 600000` on the call. It stops the
     command at the repair's deadline and starts none after it. `not run` or `stopped` means
     your time is over: run nothing more, take back an edit you could not confirm
     (`git checkout -- <files>`), and return.
   - **Only the failing test files, by name**: the unit runner with the failing files, the
     `e2e-story` template filled with the failing flow files, a red `build` step as the build
     command. Never a suite, a slice, a shard or a tag; never `test`, `e2e`, `e2e-core` or
     `e2e-all`.
   - **First every failing file once more, unchanged, in one call.** Green now → `flaky`; it is
     not looked at again.
   - **Then the ones still red: find the cause in the sprint's diff and fix it.** Read the
     failure and what the sprint changed in the code it exercises
     (`git diff <sprint-base>..HEAD -- <paths>`). No bisect, no run on another commit, no
     worktree, no second checkout. Fix the cause, never the test: no assertion weakened, no
     timeout or time margin raised, no entry in a skip, known or quarantine list — a test
     loosened until the gate goes green is the regression shipped. Then those files once more,
     in one call. Green → `fixed`, with the story whose commit changed that code (a judgment
     from the diff, and you say so). Still red, or the cause is not in the sprint's diff →
     `open`, with the edit taken back.
   - **A file runs at most twice**: once unchanged, once after its fix. There is no third run,
     and no run "under less load".
   - Commit nothing. Return at most 12 lines: per failing test `fixed · story <id> · <cause>`,
     `flaky · <what it looked like>` or `open · <cause, or "not found">`, the files you
     changed, and the runner's last `==` line.

   When it returns, `bash "<gate>/gate.sh" close` writes the repair's minutes into the trail,
   and the gate is **decided**: you launch nothing — no suite, no second agent, no
   confirmation run, no baseline in a worktree — and a test it did not settle is `open`.
   Measured without these limits: nine launches of the same 15-minute suite in one gate, and
   the 48-minute repair named above.
5. **Per verdict:**
   - `fixed` → commit on the work branch with the gate-fix subject from `## Commit subjects`
     (only with `auto-commit-per-story: true`, same rules as phase 2), and append one line to
     that story's `## Done` naming the regression and the fix commit.
   - `flaky` → quarantined, not just reported. A flow gets an entry in the list at the
     profile's `e2e-quarantine` — `{ flow, reason, story, since: $1 }`, `flow` being the test
     or flow name and the reason the agent's one line — and one tech-debt line in phase 3's
     roadmap update; a flaky unit test gets the tech-debt line only. A quarantined test that
     fails again is an expected failure: it does not turn the gate red and is not looked at
     again; one that passes is reported as an unexpected pass. Still quarantined two sprints
     later, it is a `kind: debt` story at the next `/roadmap check`, not a roadmap line. With
     `e2e-quarantine: none` the tech-debt line is all there is, and the review says the
     project has no quarantine yet.
   - `open` → **a blocker for the merge, and a story — not another run.** Write a story draft
     (`<requirements>/_TEMPLATE.md`, `status: draft`, `kind: debt`) named after the failing
     test, with its first error line and the agent's cause; the review links it under
     **Blocked / open** and says plainly that the merge waits for it, and the sprint-end card
     (phase 3 step 2b) says so in its context. The story file of a finished story is not moved
     back out of `done/`; the blocker is the sprint's, not a reopened story.
6. **Record** under `## Regression gate` in `sprint.md` (append the section if missing). Its
   first line has a fixed shape, because the roadmap check and the solution architect read
   it: `Gate: <n> of <budget> min · inside budget`, `· over budget` or `· stopped at <2 ×
   budget> min`, plus `· repair <m> min` if there was one. Under it: the commit it ran on,
   each step with its result and its minutes, per failure its verdict and outcome (`fixed in
   <sha>` / `flaky → quarantined` / `open → story <id>`), every step that was stopped or never
   started, the quarantine entries written and any unexpected pass, and `flows: none —
   e2e-core not set` where that holds. This is the resume marker, and the source for the
   review. Recording the gate closes it: `TaskStop` a gate task that is somehow still running
   — a result that arrives after the record cannot change it, and its notification after the
   final report would restart the sprint (`## Closing the run`) — then `rm -rf "<gate>"`; the
   record and the trail are what survive.

## Phase 3 — Sprint review

1. **`<sprints>/$1/review.md`** you write yourself from the collected results (in the
   profile's `doc-language`). It moves to `<sprints>/done/$1/` in step 6, so write every
   relative link in it for that final location, one folder deeper:
   - **Overview:** sprint goal + table (story · status · short commit description).
   - **Implemented stories:** 1–3 lines each on what was built.
   - **Findings & decisions:** aggregated from the `## Decisions (Sprint)` sections, the
     build feedback and the review findings — input for the next sprint planning
     (corrections, direction decisions). Every review finding left deliberately unfixed
     leaves the review in this step: as a story draft (`<requirements>/_TEMPLATE.md`,
     `status: draft`, `kind: debt` when it repairs rather than adds) or, if small and
     decision-free, as a tech-debt line for step 3. This
     section links to them and keeps no list of its own. Measured without it: ~15 and ~25
     unfixed findings in two sprints' reviews, none of which ever left them.
   - **Assumptions** (unattended run only, `## Unattended mode`): one line each
     `<story> · <question>: <option> → A0xx`.
   - **Blocked / open:** blocked stories with their reason and the id of the card that asks
     the user to decide (`→ A007`) — the question itself stays in the card.
   - **Regression gate:** from `## Regression gate` in `sprint.md` — the steps with their
     minutes against the budget, the result, and per failure the test, the story it was
     attributed to and what happened (fixed in which commit, flaky and quarantined, open with
     its story draft). A test that is still red is listed under **Blocked / open** as well, and
     the review says plainly: do not merge (with `sprint-branch: false`: do not push or
     release) before it is resolved. A gate over its budget is named here with its minutes,
     and one that was stopped as `gate incomplete` with the step it stopped in — neither is a
     blocker, a card or a finding to fix: it is on record for the solution architect
     (`/solution-architect`), who brings in the test engineer. And one sentence that is always
     there: the full flow suites did not run in this sprint — they run in the release prep,
     before a release.
   - **Acceptance:** one section listing, per story, the criteria and the test that proved
     each one (from the Done sections) — and separately every `manual residue` with its
     reason. That list is the sprint's acceptance record. It is also the honest place to say
     that a criterion was covered a level below the real surface because the `e2e` harness
     does not exist yet. A residue's line names its card (`→ A007`).
   - **Tier record:** one table from the `tiers:` lines the build agents returned — story ·
     Ds · hard Ds · review stages · review cycles · agents dispatched · build minutes (from the
     trail) — plus a totals row and one sentence: did the second-stage (hard) review find
     anything the default review had missed? That table is the sprint's cost signal: the hard
     tier is the bulk of the bill, and the next planning reads this table to decide whether the
     budget in `refine.md` holds or needs tightening. A hard review that found nothing new
     three sprints in a row is the cue to drop it to a final confirmation only.
2. **`<sprints>/$1/testplan.md`** — governed by `testplan` in the profile, and **it is not an
   acceptance gate**; the tests are. Default `optional`:
   - **`optional`:** collect every `manual residue` line from the sprint's stories. If there
     are none, **write no file** and say so in the review — nothing here needs a human. If
     there are some, write only those: per residue the reason it cannot be automated, the
     preparation, the steps and the expected result. Nothing else goes in — a criterion with
     a passing test is not walked again by hand.
   - **`required`:** delegate to ONE fresh `Agent` (`model: "sonnet"`,
     `run_in_background: false`) to write the full step-by-step plan for the sprint's use
     cases: read the story files (`## Acceptance Criteria`, `## Acceptance Tests`, legacy
     `## Test Plan (manual acceptance)`) and the surface actually built, in the code. Per use
     case **preparation** (how to start the app per the README, test content), **steps**
     (where to click, what to type), **expected result**. Only use cases from stories actually
     implemented in this sprint, no invented features.
   - **`off`:** skip the file entirely.

   Where the file is written, every manual-residue item in it names its card (`→ A007`).
2b. **The sprint-end card** (`## Cards`). What now waits on the user to end the sprint is one
   `do` card, `story: none`: with `sprint-branch: true` the merge of the sprint branch into
   `branch-base`, with `false` the push of `branch-base`. Its steps are numbered — read
   `<sprints>/done/$1/review.md`, then the merge or the push, then the `Expect:` line with
   what the branch looks like afterwards — and its context says in one
   sentence what the sprint delivered and, if phase 2b left a merge blocker, that the merge
   waits for it. An open card for the same step from an earlier sprint is updated (`sprint: $1`,
   the new context) instead of a second one. It is written here so that it is in the review
   commit.
3. **Update the roadmap** (`roadmap-path`) — it is a one-screen map, and this step touches
   exactly three places in it, never more:
   - **The milestone's table row:** sprint link (to `review.md` at its final path,
     `<sprints>/done/$1/review.md`), status from the real state —
     all its stories done means **`done <date>`**, not "built, acceptance pending"; there is no
     user acceptance step gating this, the criteria were proven by their tests, and what a
     later walk-through finds becomes a new story in a new sprint. The row's note is at most
     one sentence (a blocked story, a deliberate omission) or empty. Gaps, manual residue and
     criteria covered below the real surface stay in `review.md` — the roadmap **never** gets a
     "Gaps/notes" paragraph.
   - **"Tech debt"** ("Follow-ups worth doing" in an older roadmap): one line per finding that
     is worth doing, needs no decision and is not a story yet, with `[SNN review](…/review.md)`
     as its source. Remove lines this sprint has made obsolete — a story that paid a debt
     removes its line. Anything bigger is a story draft (step 1), not a roadmap line.
   - **"Where we stand"** and "As of": rewrite the block (max. five lines) — what was just
     finished, what is next, and the cards line: how many cards are open, with a link to
     `<asks>` — the count, never the requests (its shape: `.claude/commands/roadmap.md`).
   If every milestone of a concept's phase is thereby `done`: `git mv` the concept to
   `systems-path` and update its status line.
4. **If `changelog-path` is set in the profile:** check that every story done in this sprint
   whose `Change type:` is `feat`, `fix` or `perf` has its entry there, **in the open block** —
   where the release reads its notes, decided by `changelog-style` exactly as `build.md` step 9b
   says (`unreleased`: under the `Unreleased` heading; `version-section`: the topmost section
   that is not on the release branch yet). `/build` writes them per story; this is the sweep
   that catches the ones it missed and the ones it put in the wrong place. A missing entry is a
   finding in the review, not something you fix silently — add it, and say in the review that
   it was added late. **A published section is never changed:** if
   `git diff <sprint-base>..HEAD -- <changelog-path>` touches a version section that exists on
   `origin/<release-branch>`, move those lines into the open block, restore the section to its
   text at its tag (on the release branch, without a tag), and name it as a finding. When `changelog-path` is `none`, skip this.
5. `sprint.md`: `status: done` as soon as every story is `done` or visibly marked blocked,
   and the regression gate (phase 2b) is recorded — green, or its red result named as a
   blocker in the review.
   Nothing is held open for an acceptance round — a sprint is finished when its work is
   finished, and a story stays open only for a blocker that makes it genuinely
   uncompletable (normally caught in refinement, not here).
6. **Archive the sprint, then the final commit.** `git add -A`, then
   `git mv <sprints>/$1 <sprints>/done/$1` — the whole folder (`sprint.md`, `progress.md`,
   `review.md`, `testplan.md`), so the open sprints folder only ever shows what is still
   running. Then the commit, with the review subject from `## Commit subjects`
   (`$1: sprint review + roadmap`) — it carries the move, the
   `## Regression gate` record in `sprint.md` and the `e2e-quarantine` file the gate edited, if
   any, too (add `+ testplan` only if a `testplan.md` was actually written). Move and commit
   happen together, in this order, in one step: the review commit is the one phase 4 checks, so
   the move must be in it, never after it. Everything after this step that names the sprint's
   folder means `<sprints>/done/$1/`.

## Phase 4 — Releasable (after the review commit, last)

The sprint ends releasable: the commit the user merges, opens a PR from or releases is the one
the last check ran on. The gate ran before phase 3, and phase 3 edits files after it — a roadmap
line, a moved story, a debt row. In a project whose tests read those files, an unchecked review
commit is how a green gate turns into a red PR (measured: a green 93-minute gate phase, then one
roadmap line added by the review commit failed the PR's unit tests). So this phase runs last, and
**nothing of the sprint is committed after its green run.**

**The stage decides whether there is a release check at all.** In `stage: prototype` or `mvp`
the project has no release to check yet — no pipeline, or one nobody relies on — and a check
that can only answer `UNVERIFIED` is noise the user learns to ignore. There, run steps 1, 1b and 2
and skip 3 and 4: the verdict is `releasable: not tracked · stage <stage>`, written as the trail's
`- <ts> · $1 · release-check · done · releasable: not tracked · stage <stage>` line and reported
in step 5 without a step table and without a record line. The regression gate of phase 2b was
this sprint's gate. In `stage: stable` or `live`, and in a profile without `stage`, every step
runs. When the repository has outgrown its stage — a release workflow appeared, a tag — the
roadmap check of step 1 says so in the roadmap's `## Stage`; you do not change the stage.

1. **Roadmap check.** Status line and the `roadmap-check · started` line in `<trail>`
   (`## Status lines`), its `done` line when the agent has returned. ONE fresh
   `Agent` (`model: "sonnet"`, `run_in_background: false`) reads `.claude/commands/roadmap.md`
   and runs its mode `check` on the work branch, plus what the profile's `## Notes` add to that
   mode. It cannot ask the user: a step that needs them (an older-shape rebuild, a decision) is
   reported, not done. It commits nothing and returns its report in at most 15 lines. What it
   changed is committed at the end of step 1b, with the roadmap-check subject (`## Commit
   subjects`). Its report
   goes into the final report — the stage line with its advice and `tech debt <n>/<limit>`
   included, never dropped by compaction.
   **Cards:** where step 3 will run, close — before the agent starts — the release card an
   earlier run of this phase or of `/release-check` left open (the open card titled
   `releasable: …`), with `superseded: phase 4 of $1 ran again` under its `## Answer`
   (`## Cards`): this run reaches its own verdict. That change, the cards the agent closed and
   a card that is still uncommitted count as changed files of this step's commit.
1b. **The solution architect, when the roadmap check asks for one — started by you, not by
   the user.** A review nobody starts is advice nobody reads. All three must hold; otherwise
   skip to the commit at the end of this step, and the advice stays advice:
   - `architect-auto` in the profile is not `false` (a missing key counts as `true`);
   - the project has the skill, `.claude/skills/solution-architect/SKILL.md` (tech-rules
     installs it);
   - the roadmap's `## Stage` holds an advice line ending in `/solution-architect` whose
     `since <SNN>` is later than `last-sprint` in the frontmatter of the newest
     `<architecture-path>/*-solution-review.md` — with no review, or one without that key, any
     such line. That keeps it to one review per reason: a line an earlier review has already
     seen does not start another.

   Then the status line and the `solution-architect · started` line in `<trail>`, its `done`
   line when the agent has returned. ONE fresh `Agent` (`subagent_type: "general-purpose"`,
   **`model: "opus"`**, `run_in_background: false`): it reads
   `.claude/skills/solution-architect/SKILL.md` completely and follows it with the argument
   `auto`, the advice lines as its focus and `$1` as the sprint that just ended. `auto` is the
   skill's own mode for running without the user: it asks nothing. It commits nothing and
   returns at most 15 lines — the review's path, current → recommended stage, the sprints it
   evaluated and what repeats, the `Changes:` line, the gate's health and cost, each decision
   it assumed or left open, the specialists it commissions, the story ids it drafted. No
   retry: a return without a review path is one line in the final report (`solution review:
   not written — <reason> · /solution-architect`).
   **Card:** a review that changes the profile (its `Changes:` line is not empty), assumed or
   left open a decision, or commissions a specialist is one `do` card (`## Cards`; `story:
   none`), titled `Solution review <date>: apply it`. Its numbered steps: read the review (its
   path); `/ai-scrum:setup`, which offers the review's profile diff; each commissioned command
   as the review spells it; then `Expect:` the roadmap's advice line gone after the next
   `/roadmap check`. Every assumed or open decision is one line of its context, with the
   alternative. A review with none of the three needs nobody: no card. You apply nothing of
   the review yourself — not the profile diff, not a story's status.
   **Then the commit** of everything steps 1 and 1b changed — the roadmap, the review, the
   story drafts, the cards — with the roadmap-check subject (`## Commit subjects`). It comes
   before step 3 on purpose: the release check then runs on a tree that already holds them.
2. **The release branch, once more.** Part B of `.claude/commands/release-check.md` again: if
   `origin/<release-branch>` moved during the sprint (a release, a hotfix), merge it in exactly
   as phase 0 step 4 does — before the check, so nothing is committed after it. A conflict is
   the verdict `NO — merge conflict with origin/<release-branch>: <files> · merge it and resolve
   them, then /sprint $1`, and steps 3–4 do not run.
3. **The release check, on the merge, once.** Run `.claude/commands/release-check.md` with the
   argument `sprint` — read it and follow it; you are the top-level session it needs for its one
   background run. It is what GitHub will run: the merge of `HEAD` into `origin/<release-branch>`, in a
   throwaway clone with a clean install, every blocking step of the PR lane and the release lane
   (the release as a dry run), under CI conditions — derived from the workflow files on every
   run, so it cannot drift from them. The one thing the `sprint` scope leaves out is the full
   flow suites (`e2e`, `e2e-all`): they are listed as not run and named in the verdict line,
   and they run in the release prep, which the user starts before a release — never here, and
   never because the verdict "would be more complete". Run it with `$1` as its sprint id — its trail lines in
   `<trail>` and its record carry it. Its F4 is this phase's background task: the status line
   with the `release-check · started` line, ONE background `Bash`, end the turn, read its
   summary when it returns; its F6 writes the `done` line with the verdict. `release-verify` in the profile picks the method
   (`auto`, the project's own command, or `none` — which can never be `yes`).
   A NO for a reason outside the code — a prerequisite that is not running, a step that needs
   the user (a secret, a tag that already exists), the bump with `commit-style: plain`, a release
   job that has never run on a runner (the check's F3c) — is not fixed by you. It is the
   verdict of step 5, with the action that unblocks it; after that action, `/sprint $1` runs this
   phase again.
4. **Red → fix, at most twice.** For a red step in the code — a test, a format check, the
   package, notes the sprint filed in the wrong place, subjects whose type contradicts the
   stories — ONE fresh `Agent` (`model: "sonnet"`, `run_in_background: false`) per failing step,
   with the failing output, `<work>/step-<n>.log` and the build rules that still hold: fix the
   cause, never the test. It re-runs the failing step's own check (the failing tests, the format
   check, …) once per attempt in the work tree; green → commit with the release-check-fix subject
   (`## Commit subjects`), then step 3 again — the whole check, on the new `HEAD`. A wrong subject
   is fixed by the next commit's type only when that is honest; rewriting pushed history is never
   an option, and rewriting the sprint's local commits is the user's call — report it instead.
   Two rounds without green → stop: the sprint is **not releasable**, a blocker naming the
   failing step.
5. **The verdict is reported, never committed.** Writing it into `review.md`, `sprint.md` or
   anywhere else in the repository would be the unchecked commit this phase exists to prevent.
   It is the release check's verdict line, unchanged — `releasable: yes · merge of <sha> into
   origin/<branch>@<sha> · next release <version> (<level>) · <n>/<n> blocking steps green`,
   `releasable: NO — <step>: <reason> · <what unblocks it>` or `releasable: UNVERIFIED — <steps
   not run> · <why>` — followed by its warnings and its step table. Never `yes` from a subset:
   the short suites green on `HEAD` are not a release check (measured: two sprints in a row said
   `releasable: yes` on build + test + typecheck, and both PRs went red on steps nobody had run).
   The check's own record line in `.git/ai-scrum/release-checks.jsonl` (its F6, with `"sprint":
   "$1"`) is not a repository file and not a commit; the next sprint's phase 0 compares it with
   what GitHub did. Then delete the release check's `<work>` directory.
   **A verdict `NO` or `UNVERIFIED` is also one card** (`## Cards`), `story: none`: its title
   is the verdict up to its first reason (`releasable: NO — <step>: <reason>`), `## Context`
   names what went red or did not run, `## Task` is what unblocks it — `do` with numbered steps
   and their `Expect:` line when one action does (a merge, a secret, a dry-run mode, the
   release job's first run), `decide` when the user has to choose between ways out, the one
   you recommend as option 1. The
   card is written, **not committed**: a commit after the check would move `HEAD` off the tree
   the verdict and its record name. It rides in the next commit that adds everything, and the
   final report marks it `(uncommitted)`. `yes` and `not tracked` write no card.

## Friction notes

Last step, before your report. Ask: did anything in the setup cost time, force a guess or a
workaround, and would the next run hit it too? Write at most 3 notes to `<friction>`, in the
format and under the rules in its head (the file is created from `templates/friction.md`):
`- YYYY-MM-DD · /<command> · <story, sprint or -> · <what cost time> → <what would have avoided
it>[ · cause: project|tech-rules|workflow]`. Nothing to note → write nothing. Append only, never
change or delete a line. Not for a product bug, a failing test of the story or a decision for the
user (those are a fix, a story, a card). Started by another command as a subagent → write nothing
and put the notes under a `Friction:` line in your report; only the orchestrator writes the file.

In this command: collect the `Friction:` lines of your refine, build and review agents and write
at most 3 for the whole run, the ones that cost the most.

## Closing the run — before the final report

1. **Nothing of yours is still running.** Every `Agent` call you issued has returned — a
   result reading `[Request interrupted by user for tool use]` is a *detached* agent, not a
   stopped one: it may still be editing the tree and will hand back later; say so, and never
   start a second build agent for the same story on top of it. Every background task you
   started has returned or been stopped with `TaskStop`. The gate's `<gate>` directory and the
   release check's `<work>` directory are deleted.
2. **Nothing is pending.** The gate is recorded, `review.md` and the roadmap are committed with
   the sprint folder moved to `<sprints>/done/$1/`, and
   phase 4 has its verdict on the current `HEAD`. If one of them is not, you are not at the
   final report yet.
3. **The final report is written once, and it ends the run.** Whatever arrives afterwards — a
   task notification for a launch you forgot to stop, a late agent result, a stray Monitor
   event — gets exactly one line (`Late result of <task>: <one-line outcome> — the sprint is
   reported, nothing changes`) plus a `TaskStop` if the task is still alive, and no other tool
   call: no run, no fix, no attribution, no worktree, no "one clean run to be sure". The single
   exception is a late result that contradicts the recorded gate verdict (a suite recorded
   green now red, or the reverse): one line saying exactly that, then `AskUserQuestion` whether
   to reopen the gate — reopening is the user's decision. (Unattended: no question, see
   `## Unattended mode`.) After "done" the user wants to know
   one thing: whether they can walk away. Twenty silent minutes of re-runs after the final
   report is what they experience as a hang.

## Final report to the user

The first line is phase 4's verdict — `releasable: yes · …` with the planned version and level,
or `releasable: NO — …` / `releasable: UNVERIFIED — …` with what unblocks it, loudly, because it
decides whether the user can open a PR. Directly under it its warnings and its step table, the
PR lane and the release lane step by step, and the record line (green cycles, missed, not
confirmed — a missed one loudly). In stage `prototype` or `mvp` it is the one quiet line
`releasable: not tracked · stage <stage>`, nothing under it. Second line: the stage line from the
roadmap check with its open advice, and `tech debt <n>/<limit>` — each advice with its command,
so the user does not have to read the roadmap to find it. Where phase 4 started the solution
architect, the advice it answered is replaced by one line: `solution review: <path> · <current →
recommended stage> · <what repeats> · <Changes>`, with its card's id if it has one. Then, short and complete: the work branch, stories done/blocked, the roadmap check's report
compacted, path to `review.md` (and to
`testplan.md`, if one was written — otherwise say plainly that nothing needs walking by hand),
the regression gate in one line (its minutes of the budget — `over budget` said plainly, with
`/solution-architect` as what follows — and green, or which story broke what and whether it was
fixed, or `gate incomplete`; a red gate first and loudly, because it decides the merge; and
that the full flow suites are left to the release prep), the acceptance record in one line
(criteria proven by tests / manual residues / criteria covered below the real surface), one
line of measured minutes (refine, each story, each gate command — from the trail and the gate
record; the next sprint's estimates come from there), one line of tiers (the totals row of the
tier record: `tiers: D 22 / hard 3 · hard reviews 1 of 4 · agents 41`), that nothing is still running
(`background tasks: none`, or the list and why), and that merging into `branch-base` is the
user's decision — with `sprint-branch: false` instead that the commits are already on
`branch-base` and pushing them is the user's decision. A `protected-branches` entry is never
the target of a sprint branch merge you make.

**Last, what waits on the user — as a list, never as prose.** Every open card in `<asks>`
(Grep `status: open`; read the folder, not your memory), this sprint's first, one line each with
id, kind and title, or `Waiting on you: nothing`:

```
Waiting on you:
- A012 · do · Merge sprint/S22 into dev
- A013 · do · releasable: NO — release job package has never run on a runner (uncommitted)
- A011 · look · 107: the installer shows the signed publisher
```

The merge or the push, a blocked story's decision, a manual check and a verdict that is not
`yes` are in this list as their cards. The lines above it say what happened and may name a
card's id; they do not repeat a card's steps or options.

## Rules

- **Never push. Never commit on a protected branch. No merge** — that is the user's job. Two
  exceptions, both narrow. The sprint-start commit of phase 0 on `branch-base`: one file, once,
  never pushed. And `origin/<release-branch>` merged into the work branch (phase 0 step 4, phase
  4 step 2): only that source, only into the work branch, only without a conflict, never pushed
  — it is mechanical, and a sprint without it builds on a tree the PR will never see. Merging
  the sprint into `branch-base`, the PR and the release stay the user's. `sprint-branch: false`
  changes where the commits land, never this rule: its `branch-base` is not protected, or the
  run does not start.
- **Acceptance is the test suite.** A sprint does not hand the user a list of things to click.
  Every criterion was mapped to a test in refine and proven by it in build; `review.md` records
  which test proved what. A sprint that ends with "please walk these 40 items" has failed at
  refine, not at review.
- **Narrow per story, core per sprint, everything before a release.** Each story runs only its
  own tests and flows; the sprint runs `test` and the core journeys once, in phase 2b, measured
  against `gate-budget`; every flow of the product runs in the release prep (`/release-prep`,
  tech-rules), when the user prepares a release. Never skip phase 2b to save time, never widen
  a story's gate or the sprint's to compensate, and never start `e2e` or `e2e-all` as a whole
  in phase 2b or phase 4 — each level is cheap because the next one exists.
- **You track the gate's time; the solution architect acts on it.** The minutes are in the
  trail and in the record, and `/roadmap check` turns a gate over its budget into advice. You
  never shorten, split, skip or re-tag a suite because it was slow, and you never ask the user
  to: which tests are worth their minutes is the test engineer's question, asked by the
  architect in a review.
- **The real surface (P1)**, if `ui-acceptance-required: true` (or `core`, for the criteria that
  touch one of the `core-journeys`): criteria about user actions are proven through the
  profile's `e2e` command. Where a story could only cover one a level below that — a missing
  harness, a missing trigger — it is named as a gap in `review.md` (and, if closing it is worth
  doing, as one tech-debt line in the roadmap), never quietly converted into a manual step.
- **Manual residue is the exception and it is bounded.** Only criteria that cannot be automated
  for a real reason (an OS dialog, specific hardware, a paid external service) land on a human,
  each with that reason. They are listed in the review and, per the `testplan` setting, in
  `testplan.md`. They do not hold a story or the sprint open.
- **What needs the user exists only as a card.** An open question, a blocked story, a manual
  check, the merge or the push, a release that is not `yes`: each is one card in `<asks>`
  (`## Cards`). `review.md`, `testplan.md`, the roadmap and the final report may name a card;
  none of them carries the request itself.
- Auto-commits apply only to `/sprint` on the work branch; elsewhere "never
  commit without being asked" still holds.
- **Never end a turn waiting for an agent.** A turn without a tool call ends your run — "I'll
  report back once the build agent returns" is not a pause, it is the end of the sprint, and
  the user finds out by noticing that the working tree stopped moving. Every `Agent` call is
  foreground, and the question never comes up. The **one** exception is the background `Bash`
  task of phase 2b step 2 (and, the same way, the release check's run in phase 4 step 3 — one
  at a time, never both), started by you at the top level: a background task's exit
  notification does reach this session — it never reaches a subagent, which is why the gate's
  repair agent must not start one. End that turn only after the status line, with exactly that one
  task in flight and nothing else pending — not with an agent, not with two tasks, not "to see
  how it goes".
- **There is no watchdog you can build, so do not build one.** `ScheduleWakeup` belongs to
  `/loop`; outside it the call schedules nothing and answers "no pending wakeup to cancel" — a
  sprint that calls it has armed nothing. `TaskOutput` cannot resolve a subagent id, a
  standalone `sleep` is refused, a `Monitor` dies with the turn that started it, and a dummy
  "noop" agent wakes you with the wrong result. Foreground delegation plus the one background
  task above is the whole mechanism; polling loops (`until … sleep`), heartbeat agents and
  `echo waiting` turns are not substitutes and must not be improvised — measured: a polling
  loop against a wrong path ran orphaned for two hours and forty minutes.
- **Do not switch the session model while a sprint runs**, and say so to the user if they ask
  mid-run. Every agent started without an explicit `model` inherits the session model and
  passes it down its whole subtree — flipping to Opus mid-sprint therefore re-tiers everything
  that follows, at roughly five times the price, with no visible change in behaviour.
- Context discipline: keep agent returns short; read story files only where needed — the
  state lives in `sprint.md` + story status, not in your memory. You are the orchestrator:
  reading source files yourself is an agent's job, and whatever you read is re-read on every
  turn you have left.
- If ALL stories are blocked or phase 0 fails: stop cleanly and report the state honestly.
- **Older story files** may use the previous German headings (`## Offene Fragen`,
  `## Entscheidungen (Sprint)`, `## Akzeptanzkriterien`, `## Modell-Hinweise`) — treat them
  as equivalent and keep each file's existing language.
