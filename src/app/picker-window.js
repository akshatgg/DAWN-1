'use strict';

const path = require('node:path');
const { app, BrowserWindow, ipcMain, screen } = require('electron');

const PICKER_WIDTH = 460;
const ROW_HEIGHT = 40;
const CHROME_HEIGHT = 70;
const MAX_VISIBLE_ROWS = 9;
const BLUR_GRACE_MS = 300;

/**
 * Create and manage a single reusable picker BrowserWindow.
 * @returns {{ show(pieces: Array<object>, medium: boolean): Promise<{ id: string, medium: boolean } | null>, markQuitting(): void, window: BrowserWindow }}
 */
function createPickerController() {
  let pendingResolve = null;
  let shownAt = 0;
  let isQuitting = false;
  let focusTimer = null;

  const win = new BrowserWindow({
    width: PICKER_WIDTH,
    height: ROW_HEIGHT + CHROME_HEIGHT,
    frame: false,
    resizable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(__dirname, 'picker', 'preload.js'),
    },
  });

  win.webContents.on('will-navigate', (event) => {
    event.preventDefault();
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  const readyPromise = win.loadFile(path.join(__dirname, 'picker', 'picker.html'));

  function cancelActive() {
    clearTimeout(focusTimer);
    if (!pendingResolve) return;
    const resolve = pendingResolve;
    pendingResolve = null;
    if (!win.isDestroyed()) {
      win.hide();
    }
    if (process.platform === 'darwin') {
      app.hide();
    }
    resolve(null);
  }

  win.on('blur', () => {
    if (!pendingResolve) return;
    if (Date.now() - shownAt < BLUR_GRACE_MS) return;
    cancelActive();
  });

  win.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      cancelActive();
    }
  });

  ipcMain.on('picker:choose', (event, payload) => {
    if (win.isDestroyed() || event.sender !== win.webContents || !pendingResolve) {
      return;
    }
    clearTimeout(focusTimer);
    const resolve = pendingResolve;
    pendingResolve = null;
    win.hide();
    resolve({
      id: payload?.id,
      medium: Boolean(payload?.medium),
    });
  });

  ipcMain.on('picker:cancel', (event) => {
    if (win.isDestroyed() || event.sender !== win.webContents) {
      return;
    }
    cancelActive();
  });

  async function show(pieces, medium) {
    await readyPromise;

    if (pendingResolve) {
      cancelActive();
    }

    const height = Math.min(MAX_VISIBLE_ROWS, pieces.length) * ROW_HEIGHT + CHROME_HEIGHT;
    const cursor = screen.getCursorScreenPoint();
    const { workArea } = screen.getDisplayNearestPoint(cursor);
    const x = Math.round(workArea.x + (workArea.width - PICKER_WIDTH) / 2);
    const y = Math.round(workArea.y + (workArea.height - height) / 2);

    win.setResizable(true);
    win.setBounds({ x, y, width: PICKER_WIDTH, height });
    win.setResizable(false);

    win.webContents.send('picker:data', { pieces, medium: Boolean(medium) });

    return new Promise((resolve) => {
      pendingResolve = resolve;
      win.setVisibleOnAllWorkspaces(true, {
        visibleOnFullScreen: true,
        skipTransformProcessType: true,
      });
      win.setAlwaysOnTop(true, 'pop-up-menu');
      if (process.platform === 'darwin') {
        app.focus({ steal: true });
      }
      shownAt = Date.now();
      win.show();
      win.focus();
      clearTimeout(focusTimer);
      focusTimer = setTimeout(() => {
        if (pendingResolve && !win.isDestroyed() && !win.isFocused()) {
          cancelActive();
        }
      }, BLUR_GRACE_MS);
    });
  }

  return {
    show,
    markQuitting() {
      isQuitting = true;
      clearTimeout(focusTimer);
    },
    window: win,
  };
}

module.exports = { createPickerController };
