'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('cleanPasteStatus', {
  onData(cb) {
    ipcRenderer.removeAllListeners('status:data');
    ipcRenderer.on('status:data', (_event, data) => cb(data));
  },
  openAccessibility() {
    ipcRenderer.send('status:open-accessibility');
  },
  hide() {
    ipcRenderer.send('status:hide');
  },
  quit() {
    ipcRenderer.send('status:quit');
  },
});
