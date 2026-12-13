---
id: A025
kind: decide
status: open
story: 377
sprint: S51
holds: story 377 is blocked
assumed: none
created: 2026-12-13
---

# Story 377: the real mixer's peak differs between two identical passes

## Context

D5 now runs on the shareware data: the loud segment, the lead (max 2592 of 4800 frames) and the RMS level (-0.018 dB) are green, but "restored peak never above" is red (0.2366 vs 0.2256). Two rewound passes at the same volume already differ in 65644 of 65664 samples and about 13% in peak, so the mixer is not sample-deterministic after `_q2l_seek` plus `capture_begin`; RMS stays within 0.02 dB.

## Task

1. **Peak tolerance**: change the criterion to "peak within 1.5 dB, RMS within 0.1 dB" and finish verify, review and Done; cheap, and RMS still proves the level.
2. **Deterministic passes**: investigate the engine so two passes are sample-aligned, keeping the exact peak rule; an engine patch of unknown size.
3. **Drop the peak check**: prove the level by RMS alone and keep the clipping proof in the loud segment.

## Evidence

docs/requirements/377-integrated-sound-is-clean-and-in-time.md

## Answer
