'use strict';

const path = require('node:path');
const { app, BrowserWindow, ipcMain, shell, systemPreferences } = require('electron');

const { defaultSettings } = require('./settings');
const { buildStatus } = require('./status');

const STATUS_WIDTH = 440;
const STATUS_HEIGHT = 360;
const ACCESSIBILITY_URL = 'x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility';

/**
 * Create and manage a lazily-created, reusable status BrowserWindow.
 * @param {{ getShortcut?: () => string, getAutoFormat?: () => boolean }} [opts]
 * @returns {{ show(): Promise<void>, refresh(): void, markQuitting(): void, window(): BrowserWindow | null }}
 */
function createStatusWindow({ getShortcut, getAutoFormat } = {}) {
  let win = null;
  let readyPromise = null;
  let isQuitting = false;

  function buildPayload() {
    const accessibilityTrusted = process.platform === 'darwin'
      ? systemPreferences.isTrustedAccessibilityClient(false)
      : true;
    const shortcut = (typeof getShortcut === 'function' && getShortcut())
      || defaultSettings(process.platform).shortcut;
    const rawAutoFormat = typeof getAutoFormat === 'function' ? getAutoFormat() : undefined;
    const autoFormat = rawAutoFormat !== undefined
      ? Boolean(rawAutoFormat)
      : defaultSettings(process.platform).autoFormat;

    return {
      ...buildStatus({
        platform: process.platform,
        shortcut,
        accessibilityTrusted,
        autoFormat,
      }),
      platform: process.platform,
    };
  }

  function sendStatus() {
    if (!win || win.isDestroyed()) return;
    win.webContents.send('status:data', buildPayload());
  }

  function isFromWindow(event) {
    return Boolean(win && !win.isDestroyed() && event.sender === win.webContents);
  }

  ipcMain.on('status:open-accessibility', (event) => {
    if (!isFromWindow(event)) return;
    shell.openExternal(ACCESSIBILITY_URL).catch(() => {});
  });

  ipcMain.on('status:hide', (event) => {
    if (!isFromWindow(event)) return;
    win.hide();
  });

  ipcMain.on('status:quit', (event) => {
    if (!isFromWindow(event)) return;
    app.quit();
  });

  function ensureWindow() {
    if (win && !win.isDestroyed()) return;

    win = new BrowserWindow({
      width: STATUS_WIDTH,
      height: STATUS_HEIGHT,
      resizable: false,
      center: true,
      title: 'Clean Paste',
      show: false,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        preload: path.join(__dirname, 'status', 'preload.js'),
      },
    });

    win.webContents.on('will-navigate', (event) => {
      event.preventDefault();
    });
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

    win.on('close', (event) => {
      if (!isQuitting) {
        event.preventDefault();
        win.hide();
      }
    });

    win.on('focus', () => {
      readyPromise?.then(() => {
        sendStatus();
      });
    });

    win.on('closed', () => {
      win = null;
      readyPromise = null;
    });

    readyPromise = win.loadFile(path.join(__dirname, 'status', 'status.html'));
  }

  async function show() {
    ensureWindow();
    await readyPromise;
    if (!win || win.isDestroyed()) return;

    sendStatus();
    if (process.platform === 'darwin') {
      app.focus({ steal: true });
    }
    if (win.isMinimized()) {
      win.restore();
    }
    win.show();
    win.focus();
  }

  return {
    show,
    refresh() {
      readyPromise?.then(() => {
        sendStatus();
      });
    },
    markQuitting() {
      isQuitting = true;
    },
    window: () => win,
  };
}

module.exports = { createStatusWindow };
