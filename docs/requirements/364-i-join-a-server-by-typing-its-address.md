---
id: 364
title: I join a server by typing its address
status: draft # draft -> ready -> in-progress -> done
kind: feature
created: 2026-12-10
---

## Requirement

I want to type a server address (IP or host name, port optional) where I start the active
installation and press Join to connect to it — for servers that are not in the list, such as a
private server a friend tells me about.

Context:

- User feedback, 2026-12-10.
- Join flow: `useJoinFlow` (stories 181, 257); address parsing `parseServerAddress` (shared);
  launch adds `+connect` (`src/main/services/launch-plan.ts`). A join passes no mod (story 251).
  An address book exists (`AddToAddressBookDialog.tsx`).
- Placement is refine's, per the design system, near Play/Join.

## Acceptance Criteria

- [ ] **AC1** — The address field accepts `1.2.3.4`, `1.2.3.4:27911` and `host.example:27910`;
      Join starts the active installation connected to that address.
- [ ] **AC2** — Without a port the Quake II default 27910 is used.
- [ ] **AC3** — An address that cannot be parsed disables Join and shows the reason as visible
      text.
- [ ] **AC4** — Enter in the field joins.
- [ ] **AC5** — The join runs the same flow as for a listed server (password and spectator prompts,
      handling of an already running game).

## Open Questions


## Decisions (Sprint)

- No address history and no 'Add to address book' from the field in this story. Default taken without a clarify round.

## Plan

## Deliverables

## Model Hints

## Acceptance Tests

## Done
