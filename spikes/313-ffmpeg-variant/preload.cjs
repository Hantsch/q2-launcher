const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('spike', {
  start: (cfg) => ipcRenderer.invoke('spike313:start', cfg),
  push: (bytes) => ipcRenderer.invoke('spike313:push', bytes),
  finish: () => ipcRenderer.invoke('spike313:finish'),
  report: (json) => ipcRenderer.send('spike313:report', json),
})
