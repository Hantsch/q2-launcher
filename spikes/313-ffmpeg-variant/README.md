# Spike 313: ffmpeg export variant

Compares A (WebCodecs VP9 + PCM in append-only Matroska by Mediabunny, piped to ffmpeg) with B (raw I420 piped to ffmpeg).
Run: `npm install`, `npx electron .` (writes results/), then `node verify.mjs`. Verdict in RESULT.md.
