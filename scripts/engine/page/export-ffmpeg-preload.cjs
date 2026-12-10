// Sandboxed preload of the export page's ffmpeg tier: the report channel plus the four invoke
// channels the product's renderer reaches main through. (story 313)
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('spike', {
  report: (obj) => ipcRenderer.send('spike:report', obj),
  ffmpeg: {
    open: (params) => ipcRenderer.invoke('export-ffmpeg:open', params),
    push: (req) => ipcRenderer.invoke('export-ffmpeg:push', req),
    finish: (handle) => ipcRenderer.invoke('export-ffmpeg:finish', handle),
    abort: (handle) => ipcRenderer.invoke('export-ffmpeg:abort', handle),
  },
})
