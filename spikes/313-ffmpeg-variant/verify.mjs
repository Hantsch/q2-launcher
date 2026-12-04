import { ALL_FORMATS, FilePathSource, Input } from 'mediabunny'
for (const f of process.argv.slice(2)) {
  const i = new Input({ source: new FilePathSource(f), formats: ALL_FORMATS })
  const v = await i.getPrimaryVideoTrack(),
    a = await i.getPrimaryAudioTrack()
  console.log(f, v?.codec, a?.codec, await i.computeDuration())
}
