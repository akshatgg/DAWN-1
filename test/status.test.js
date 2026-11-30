'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { buildStatus } = require('../src/app/status');

test('mac status with permission', () => {
  const s = buildStatus({ platform: 'darwin', shortcut: 'Control+Command+V', accessibilityTrusted: true });
  assert.equal(s.title, 'Clean Paste is running');
  assert.equal(s.shortcutLabel, '⌃⌘V');
  assert.deepEqual(s.permission, { needed: true, ok: true, label: 'Accessibility permission is on' });
  assert.equal(s.steps.length, 3);
  assert.equal(s.steps[2], 'Press ⌃⌘V instead of normal paste');
});

test('mac status without permission', () => {
  const s = buildStatus({ platform: 'darwin', shortcut: 'Control+Command+V', accessibilityTrusted: false });
  assert.equal(s.permission.ok, false);
  assert.match(s.permission.label, /Turn on Accessibility/);
});

test('mac symbols for option and shift', () => {
  assert.equal(buildStatus({ platform: 'darwin', shortcut: 'Shift+Alt+Command+P', accessibilityTrusted: true }).shortcutLabel, '⇧⌥⌘P');
});

test('windows status', () => {
  const s = buildStatus({ platform: 'win32', shortcut: 'Control+Alt+Shift+V', accessibilityTrusted: false });
  assert.equal(s.shortcutLabel, 'Ctrl+Alt+Shift+V');
  assert.deepEqual(s.permission, { needed: false, ok: true, label: '' });
});

test('auto-format status on mac', () => {
  const s = buildStatus({ platform: 'darwin', shortcut: 'Control+Command+V', accessibilityTrusted: false, autoFormat: true });
  assert.equal(s.steps[2], 'Press ⌘V as usual — or ⌃⌘V to pick one part');
  assert.match(s.permission.label, /^Optional:/);
});
