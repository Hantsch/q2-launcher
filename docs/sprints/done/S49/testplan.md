# S49 manual residue

Only what no automated test can do. Everything else is proven by the suite.

| Story | Why it cannot be automated                            | Steps                                                                                                                    | Expected                                                                    |
| ----- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------- |
| 356   | Playwright cannot drive a native folder dialog        | Library with two installations; Demos > select a demo > Move > Choose folder…                                            | The dialog opens in the active installation's base folder                   |
| 359   | The harness overlay is not focusable over a real game | Play a demo in engine mode, enter cinema, click Add comment, type, Enter                                                 | The field takes the keys; the comment shows in the launcher's list          |
| 361   | The stub engine has no sound                          | Play a demo with sound in Q2PRO, pause by button, bound key and Add comment                                              | The last sound stops and does not loop; resuming plays on                   |
| 361   | Pure-R1Q2 sessions have no control channel            | Play a demo in R1Q2 without Q2PRO                                                                                        | Known gap (needs the R1Q2 control channel item), controls show their reason |
| 362   | Stub engine instead of a real binary                  | Pause in the engine window, watch the strip                                                                              | Play icon within a second; Pause again after resume                         |
| 363   | The repro demos need custom maps                      | Play `shad-qw_DS04_q2duel5…dm2` and `shad_yin_kaktus_edlcc2026.mvd2` integrated on an r1q2 installation that has the map | Plays, or refuses naming the missing `maps/*.bsp`                           |
