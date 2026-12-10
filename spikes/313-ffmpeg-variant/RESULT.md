# Spike 313 result: ffmpeg export variant

**Chosen: A** (WebCodecs VP9 + PCM, Mediabunny append-only Matroska, piped to ffmpeg stdin). A is faster than B at both sizes, so B (raw I420) is not chosen.

Host: Intel i7-13700K, NVIDIA RTX 4080, Windows, Electron 43.8.4, ffmpeg GPL n8.1.4 (resources/bin), Mediabunny 1.65.0.

End-to-end frames/s (240 frames, moving 2D-canvas pattern, real Electron IPC `invoke` main <- page, until ffmpeg exited; one run each):

| Variant                                                  | 1280x720p30 | 1920x1080p60 |
| -------------------------------------------------------- | ----------- | ------------ |
| A (VP9 prefer-software -> MKV -> ffmpeg, with PCM audio) | 147.3       | 97.3         |
| B (raw I420 over IPC, no audio, JS RGBA->I420 in page)   | 131.8       | 52.9         |

- PCM (`pcm-s16`) in append-only Matroska: worked, ffmpeg read it and encoded AAC. Opus also worked (144.1 fps at 720p30), so no fallback is needed.
- A's MP4s read back with Mediabunny `Input` as video `avc` + audio `aac` (720p30 8 s, 1080p60 4 s), ffmpeg stderr empty, exit 0.
- Why: B moves 3.1 MB/frame (746 MB at 1080p60) over IPC and pays the page-side I420 conversion; A moves about 8-10 MB for the whole run. Caveat: the pattern is cheap to encode and the page conversion in B is unoptimised JS, so the absolute numbers say little about real content. The IPC volume gap is the lasting argument.
- Reproduce: `npm install`, `npx electron .`, `node verify.mjs results/A-*.mp4`.
