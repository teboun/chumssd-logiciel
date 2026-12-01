// Bridge between the page and the desktop app: only file saving is exposed.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('chumssdDesktop', {
  save: (name, bytes) => ipcRenderer.invoke('save-file', String(name), bytes),
  platform: process.platform,
});
