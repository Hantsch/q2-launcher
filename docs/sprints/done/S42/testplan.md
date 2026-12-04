# S42 manual residue

Not an acceptance gate; the automated tests are. These are the only steps left for a person.

1. **Captured sound (305).** Preparation: `npm run engine:smoke -- --dump-wav`. Steps: play `.engine-test/capture-1280x720.wav`. Expected: no gaps or clicks, shots audible.
2. **Linux AAC (306).** Preparation: `npm run build:dev` on a Linux desktop. Steps: export a demo with Sound on, open the MP4 in VLC. Expected: sound plays in sync.
3. **Export presets and speed (308).** Steps: export at quality "small" and at 0.5x. Expected: no visible artefacts beyond the preset; sound plays at the video's real-time axis.
4. **Cinema and fullscreen (309).** Steps: integrated playback in cinema and fullscreen on 1440p and 4K monitors (DPR 1.5 and 2). Expected: picture fills the window, canvas stays sharp.
5. **HUD menu (310).** Steps: in both modes toggle status bar and crosshair with real Q2PRO, then check `config.cfg`. Expected: elements visibly go; `config.cfg` is unchanged afterwards.
