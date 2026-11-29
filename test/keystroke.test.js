'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { pasteCommand, sendPaste } = require('../src/app/keystroke');

test('mac waits for modifiers to be released, then posts Cmd+V key events', () => {
  assert.deepEqual(pasteCommand('darwin'), {
    cmd: 'osascript',
    args: [
      '-l', 'JavaScript', '-e',
      'ObjC.import("CoreGraphics"); for (let i = 0; i < 100 && ($.CGEventSourceFlagsState(1) & 0x1E0000); i++) delay(0.02); const s = $.CGEventSourceCreate(1); for (const down of [true, false]) { const e = $.CGEventCreateKeyboardEvent(s, 9, down); $.CGEventSetFlags(e, 0x100000); $.CGEventPost(0, e); }',
    ],
  });
});
test('windows waits for modifiers to be released, then sends Ctrl+V', () => {
  assert.deepEqual(pasteCommand('win32'), {
    cmd: 'powershell.exe',
    args: [
      '-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command',
      "Add-Type -AssemblyName System.Windows.Forms; $i=0; while ([System.Windows.Forms.Control]::ModifierKeys -ne 'None' -and $i -lt 100) { Start-Sleep -Milliseconds 20; $i++ }; [System.Windows.Forms.SendKeys]::SendWait('^v')",
    ],
  });
});
test('other platforms throw', () => {
  assert.throws(() => pasteCommand('linux'), /Unsupported platform: linux/);
});
test('sendPaste runs the command hidden and propagates failure', async () => {
  const calls = [];
  await sendPaste('darwin', (cmd, args, opts, cb) => { calls.push([cmd, args, opts]); cb(null); });
  assert.equal(calls[0][0], 'osascript');
  assert.equal(calls[0][2].windowsHide, true);
  await assert.rejects(sendPaste('darwin', (c, a, o, cb) => cb(new Error('not allowed'))), /not allowed/);
});
