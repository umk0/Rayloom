// SPDX-License-Identifier: GPL-2.0-or-later
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('launcher', {
  onState: callback => ipcRenderer.on('rayloom:launcher', (_event, state) => callback(state)),
  action: name => ipcRenderer.send('rayloom:launcher-action', name),
});
