# Sprint S43 test plan

Manual residue only; every other criterion has a passing test. Not an acceptance gate.

## 311 Watch the fixture MVD2 play integrated and confirm Go

- **Reason:** the picture, the seek and the POV switch are proven by harness runs; whether the spike's Go verdict holds visually needs a person.
- **Preparation:** `spikes/311-*` results and retail data (`Q2L_SPIKE_Q2DIR`); run the spike harness with `--demo` as the spike result describes.
- **Steps:** play the fixture MVD2 in the spike page; seek back and forth, pause, run `follow 2`.
- **Expected:** the picture plays and seeks both ways, pause holds the frame, `follow 2` switches the POV; Go for 319 stands.

## 312 GPU reset and sleep-resume recovery via Retry

- **Reason:** needs a real GPU driver reset or sleep/resume on real hardware.
- **Preparation:** `npm run build:dev`, a demo with retail data, integrated mode.
- **Steps:** play a demo, force a GPU reset (driver reset hotkey) or sleep and resume the machine.
- **Expected:** the canvas shows the lost-GPU text with Retry; Retry re-attaches at the last position; an export in progress ends with a clear message and no partial file.

## 313 An ffmpeg-made MP4 plays in Windows player and VLC

- **Reason:** needs desktop player UIs.
- **Preparation:** `npm run fetch:ffmpeg`, a dev build started with `Q2L_EXPORT_FFMPEG=1` on a system or setting without H.264 encoding.
- **Steps:** export a demo as MP4 with sound; open the file in the Windows player and in VLC.
- **Expected:** picture and AAC sound play in both, in sync, duration as exported.

## 314 Smoothness and A/V sync of a live clip

- **Reason:** needs the real engine, real audio and a human to judge.
- **Preparation:** `npm run build:dev`, retail data, a real demo.
- **Steps:** play in integrated mode, press Clip, let it run 20 s, stop, save; play the clip.
- **Expected:** smooth picture, sound in sync with the shots.

## 330 Send the contribution to MashedD

- **Reason:** the contribution itself is the user's to send, and only possible once MashedD has a web target.
- **Preparation:** MashedD `master` carries a web build (`build-web.sh` or an emscripten branch in `meson.build`); re-refine story 330 first.
- **Steps:** build the generic patch series on `master`, open the PR.
- **Expected:** the PR is open; `engine/UPSTREAM` moves once it is merged.
