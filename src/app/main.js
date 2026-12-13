'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {
  app,
  clipboard,
  ClipboardItem,
  globalShortcut,
  Menu,
  Notification,
  powerMonitor,
  powerSaveBlocker,
  systemPreferences,
  Tray,
} = require('electron');

const { prepare } = require('../core/pipeline');
const { autoConvert } = require('../core/auto');
const settingsStore = require('./settings');
const keystroke = require('./keystroke');
const { createClipboardAdapter } = require('./clipboard-adapter');
const { createClipboardWatcher } = require('./clipboard-watcher');
const { runPasteFlow } = require('./paste-flow');
const { renderTableImage } = require('./table-image');
const { createPickerController } = require('./picker-window');
const { createStatusWindow } = require('./status-window');

const APP_ID = 'com.pastewise.app';

let tray = null;
let picker = null;
let statusWindow = null;
let watcher = null;
let currentSettings = null;
let userDataDir = null;
let flowRunning = false;
let isQuitting = false;
let shortcutTimer = null;
let powerSaveBlockerId = null;
let screenLocked = false;
const AWAY_AFTER_SECONDS = 60;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function notify(body) {
  if (Notification.isSupported()) {
    new Notification({ title: 'Pastewise', body }).show();
  }
}

function showStatusWindow() {
  app.whenReady().then(() => {
    if (!statusWindow) {
      statusWindow = createStatusWindow({
        getShortcut: () => currentSettings?.shortcut,
        getAutoFormat: () => currentSettings?.autoFormat !== false,
      });
    }
    statusWindow.show();
  });
}

function rebuildTrayMenu() {
  if (!tray || !currentSettings) return;

  const menu = Menu.buildFromTemplate([
    {
      label: 'Format automatically on copy',
      type: 'checkbox',
      checked: currentSettings.autoFormat !== false,
      click: (item) => {
        saveAndSyncSettings({ ...currentSettings, autoFormat: item.checked });
      },
    },
    { type: 'separator' },
    {
      label: 'Status & help…',
      click: () => showStatusWindow(),
    },
    {
      label: `Paste formatted (${currentSettings.shortcut})`,
      click: () => triggerPaste({ fromTray: true }),
    },
    { type: 'separator' },
    {
      label: 'Tables as images (Medium)',
      type: 'checkbox',
      checked: Boolean(currentSettings.medium),
      click: (item) => {
        saveAndSyncSettings({ ...currentSettings, medium: item.checked });
      },
    },
    {
      label: 'Open at login',
      type: 'checkbox',
      checked: Boolean(currentSettings.openAtLogin),
      click: (item) => {
        const next = { ...currentSettings, openAtLogin: item.checked };
        saveAndSyncSettings(next);
        app.setLoginItemSettings({ openAtLogin: next.openAtLogin });
      },
    },
    { type: 'separator' },
    {
      label: 'Quit',
      click: () => app.quit(),
    },
  ]);

  tray.setContextMenu(menu);
}

function syncPowerSaveBlocker() {
  const shouldHold =
    process.platform === 'darwin' &&
    !isQuitting &&
    currentSettings?.autoFormat !== false;
  if (shouldHold && powerSaveBlockerId === null) {
    powerSaveBlockerId = powerSaveBlocker.start('prevent-app-suspension');
  } else if (!shouldHold && powerSaveBlockerId !== null) {
    powerSaveBlocker.stop(powerSaveBlockerId);
    powerSaveBlockerId = null;
  }
}

function saveAndSyncSettings(nextSettings) {
  currentSettings = nextSettings;
  rebuildTrayMenu();
  syncPowerSaveBlocker();
  statusWindow?.refresh?.();
  settingsStore.saveSettings(userDataDir, nextSettings);
}

function registerConfiguredShortcut() {
  if (isQuitting || !currentSettings) return false;
  try {
    return globalShortcut.register(currentSettings.shortcut, () => {
      triggerPaste({ fromTray: false });
    });
  } catch {
    return false;
  }
}

async function triggerPaste({ fromTray = false } = {}) {
  if (flowRunning) return;
  flowRunning = true;

  let pickerWasShown = false;

  try {
    await runPasteFlow({
      clipboard: createClipboardAdapter(clipboard, ClipboardItem),
      showPicker: async (pieces, medium) => {
        pickerWasShown = true;
        return picker.show(pieces, medium);
      },
      sendPaste: async () => {
        if (fromTray && process.platform === 'win32') {
          throw new Error('Tray menu took focus on Windows');
        }

        let wasRegistered = false;
        try {
          wasRegistered = globalShortcut.isRegistered(currentSettings.shortcut);
        } catch {
          wasRegistered = false;
        }
        if (wasRegistered) {
          globalShortcut.unregister(currentSettings.shortcut);
        }

        try {
          if (pickerWasShown && process.platform === 'darwin') {
            app.hide();
            await sleep(150);
          }
          await sleep(100);
          await keystroke.sendPaste();
        } finally {
          if (wasRegistered && !isQuitting) {
            clearTimeout(shortcutTimer);
            shortcutTimer = setTimeout(() => {
              registerConfiguredShortcut();
            }, 400);
          }
        }
      },
      renderTableImage,
      notify,
      settings: currentSettings,
      saveSettings: saveAndSyncSettings,
      platform: process.platform,
    });
  } catch (err) {
    notify(err && err.message ? err.message : String(err));
  } finally {
    flowRunning = false;
  }
}

async function runSelfTest(filePath) {
  try {
    if (!filePath) {
      throw new Error('Missing fixture file path for --self-test');
    }

    const clipboardAdapter = createClipboardAdapter(clipboard, ClipboardItem);
    const inputText = fs.readFileSync(path.resolve(filePath), 'utf8');
    await clipboardAdapter.writeText(inputText);

    const outcome = await runPasteFlow({
      clipboard: clipboardAdapter,
      showPicker: async () => ({ id: 'all', medium: false }),
      sendPaste: async () => {},
      renderTableImage,
      notify: () => {},
      settings: settingsStore.defaultSettings(process.platform),
      saveSettings: () => {},
      platform: process.platform,
    });

    if (outcome !== 'pasted') {
      throw new Error(`Unexpected paste flow outcome: ${outcome}`);
    }

    const html = await clipboardAdapter.readHTML();
    if (!html.includes('data-clean-paste="1"') || !html.includes('<table>')) {
      throw new Error('Clipboard HTML missing data-clean-paste="1" or <table>');
    }

    const prepared = prepare({ text: inputText, html: '' });
    const tablePiece = prepared.pieces.find((p) => p.kind === 'table');
    if (!tablePiece) {
      throw new Error('No table piece found in self-test input');
    }

    const image = await renderTableImage(tablePiece.markdown);
    const size = image.getSize();
    if (!size || size.width <= 0 || size.height <= 0) {
      throw new Error(`Invalid rendered table image size: ${JSON.stringify(size)}`);
    }

    const testStatusWindow = createStatusWindow({
      getShortcut: () => currentSettings?.shortcut,
      getAutoFormat: () => currentSettings?.autoFormat !== false,
    });
    try {
      await testStatusWindow.show();
      await sleep(300);
      const win = testStatusWindow.window();
      if (!win || win.isDestroyed()) {
        throw new Error('status window empty');
      }
      const statusResult = await win.webContents.executeJavaScript(
        'document.getElementById("title").textContent + "|" + document.querySelectorAll("#steps li, #steps > *").length',
      );
      if (statusResult !== 'Pastewise is running|3') {
        throw new Error('status window empty');
      }
    } finally {
      testStatusWindow.markQuitting();
      const win = testStatusWindow.window();
      if (win && !win.isDestroyed()) {
        win.destroy();
      }
    }

    console.log(`SELFTEST OK html=${html.length} image=${size.width}x${size.height} status=ok`);
    app.exit(0);
  } catch (err) {
    console.error(`SELFTEST FAIL ${err && err.message ? err.message : String(err)}`);
    app.exit(1);
  }
}

function handleQuitting() {
  isQuitting = true;
  clearTimeout(shortcutTimer);
  watcher?.stop();
  syncPowerSaveBlocker();
  picker?.markQuitting();
  statusWindow?.markQuitting();
}

function initApp() {
  if (!app.requestSingleInstanceLock()) {
    app.quit();
    return;
  }

  app.on('second-instance', () => {
    showStatusWindow();
  });

  if (process.platform === 'darwin') {
    app.dock?.hide();
  }

  app.on('before-quit', handleQuitting);
  app.on('session-end', handleQuitting);

  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
  });

  app.whenReady().then(() => {
    userDataDir = app.getPath('userData');
    currentSettings = settingsStore.loadSettings(userDataDir);
    app.setLoginItemSettings({ openAtLogin: currentSettings.openAtLogin });

    if (
      process.platform === 'darwin' &&
      !currentSettings.accessibilityPrompted &&
      !systemPreferences.isTrustedAccessibilityClient(false)
    ) {
      systemPreferences.isTrustedAccessibilityClient(true);
      saveAndSyncSettings({ ...currentSettings, accessibilityPrompted: true });
    }

    picker = createPickerController();
    statusWindow = createStatusWindow({
      getShortcut: () => currentSettings?.shortcut,
      getAutoFormat: () => currentSettings?.autoFormat !== false,
    });

    const clipboardAdapter = createClipboardAdapter(clipboard, ClipboardItem);
    watcher = createClipboardWatcher({
      readText: () => clipboardAdapter.readText(),
      readHTML: () => clipboardAdapter.readHTML(),
      write: (data) => clipboardAdapter.write(data),
      convert: (c) => autoConvert({ ...c, medium: Boolean(currentSettings?.medium) }),
      isAway: () => screenLocked || powerMonitor.getSystemIdleTime() >= AWAY_AFTER_SECONDS,
      isEnabled: () => currentSettings?.autoFormat !== false && !flowRunning,
    });
    powerMonitor.on('lock-screen', () => { screenLocked = true; });
    powerMonitor.on('unlock-screen', () => { screenLocked = false; });
    watcher.start();
    syncPowerSaveBlocker();

    const iconName = process.platform === 'darwin' ? 'trayTemplate.png' : 'tray-win.png';
    const iconPath = path.join(__dirname, '..', '..', 'assets', iconName);
    tray = new Tray(iconPath);
    tray.setToolTip('Pastewise');
    if (process.platform === 'win32') {
      tray.on('click', () => tray.popUpContextMenu());
    }
    rebuildTrayMenu();

    if (!registerConfiguredShortcut()) {
      notify(`Shortcut ${currentSettings.shortcut} is taken by another app. Use the tray menu instead.`);
    }

    if (!currentSettings.welcomed) {
      saveAndSyncSettings({ ...currentSettings, welcomed: true });
      statusWindow.show();
    }

    if (process.platform === 'darwin') {
      app.on('activate', () => {
        statusWindow.show();
      });
    }
  });
}

if (process.platform === 'win32') {
  app.setAppUserModelId(APP_ID);
}

app.on('window-all-closed', () => {});

const selfTestIndex = process.argv.indexOf('--self-test');
if (selfTestIndex !== -1) {
  const selfTestFile = process.argv[selfTestIndex + 1];
  if (process.platform === 'darwin') {
    app.dock?.hide();
  }
  app.whenReady().then(() => runSelfTest(selfTestFile));
} else {
  initApp();
}
