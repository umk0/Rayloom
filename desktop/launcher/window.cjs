// SPDX-License-Identifier: GPL-2.0-or-later
const { BrowserWindow, ipcMain, app } = require('electron');
const path = require('node:path');

function openLauncher({ phase, version, parent, taskbar, onReady, onRetry, onClose }) {
  const languages = [...app.getPreferredSystemLanguages(), app.getLocale()];
  const windows = process.platform === 'win32';
  const icon = path.join(__dirname, '../../public/brand', windows ? 'rayloom.ico' : 'rayloom-256.png');
  const view = new BrowserWindow({
    width: 424, height: 290, frame: false, resizable: false,
    maximizable: false, fullscreenable: false, show: false,
    parent, modal: Boolean(parent), center: true, title: 'Rayloom', backgroundColor: '#141519',
    icon,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true, sandbox: true, nodeIntegration: false,
    },
  });
  if (windows && taskbar) view.setAppDetails({ appIconPath: icon, ...taskbar });
  const contents = view.webContents;
  let state = { phase, version, languages };
  let showingError = false;
  let disposed = false, ready = false;

  function send() {
    if (!disposed && ready) contents.send('rayloom:launcher', state);
  }
  function update(next) {
    state = { ...state, ...next };
    send();
  }
  function action(event, name) {
    if (event.sender !== contents || event.senderFrame !== contents.mainFrame) return;
    if (name === 'retry' && showingError && state.retry) {
      showingError = false;
      update({ phase, detail: '', reason: '', retry: false, progress: null });
      onRetry();
    }
    if (name === 'close' && showingError) onClose();
  }
  function close() {
    if (!disposed) view.destroy();
  }

  ipcMain.on('rayloom:launcher-action', action);
  view.on('close', event => {
    event.preventDefault();
    if (showingError) onClose();
    else view.minimize();
  });
  view.once('closed', () => {
    disposed = true;
    ipcMain.removeListener('rayloom:launcher-action', action);
  });
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  contents.on('will-navigate', event => event.preventDefault());
  contents.on('did-finish-load', () => { ready = true; send(); });
  view.once('ready-to-show', () => {
    view.show();
    onReady?.();
  });
  void view.loadFile(path.join(__dirname, 'index.html')).catch(error => console.error(error));

  return {
    update,
    close,
    error(detail, { retry = Boolean(onRetry), reason } = {}) {
      showingError = true;
      update({ phase: 'error', detail, retry, reason });
    },
  };
}

module.exports = { openLauncher };
