const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('api', {
  on: (name, fn) => ipcRenderer.on(name, (_, ...a) => fn(...a)),
  region: r => ipcRenderer.send('region', r),
  send: (name, data) => ipcRenderer.send(name, data),
  get: () => ipcRenderer.invoke('get')
});
