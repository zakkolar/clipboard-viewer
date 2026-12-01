const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('clip', {
  onUpdate: (callback) => ipcRenderer.on('clipboard', (_event, data) => callback(data)),
  clear: () => ipcRenderer.invoke('clear-clipboard')
});
