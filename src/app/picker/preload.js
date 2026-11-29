'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('picker', {
  onData(cb) {
    ipcRenderer.removeAllListeners('picker:data');
    ipcRenderer.on('picker:data', (_event, data) => cb(data));
  },
  choose(id, medium) {
    ipcRenderer.send('picker:choose', { id, medium });
  },
  cancel() {
    ipcRenderer.send('picker:cancel');
  },
});
