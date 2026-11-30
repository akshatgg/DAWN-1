'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { defaultSettings, loadSettings, saveSettings } = require('../src/app/settings');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'cp-settings-'));

test('platform defaults', () => {
  assert.deepEqual(defaultSettings('darwin'), { shortcut: 'Control+Command+V', medium: false, openAtLogin: false, autoFormat: true });
  assert.equal(defaultSettings('win32').shortcut, 'Control+Alt+Shift+V');
});
test('missing file gives defaults', () => {
  assert.deepEqual(loadSettings(tmp(), 'darwin'), defaultSettings('darwin'));
});
test('round trip', () => {
  const dir = path.join(tmp(), 'nested');
  saveSettings(dir, { shortcut: 'Control+Command+V', medium: true, openAtLogin: false });
  assert.equal(loadSettings(dir, 'darwin').medium, true);
});
test('corrupt file gives defaults', () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'settings.json'), '{nope');
  assert.deepEqual(loadSettings(dir, 'win32'), defaultSettings('win32'));
});
