'use strict';

const { execFile } = require('node:child_process');

const MAC_SCRIPT =
  'ObjC.import("CoreGraphics"); for (let i = 0; i < 100 && ($.CGEventSourceFlagsState(1) & 0x1E0000); i++) delay(0.02); const s = $.CGEventSourceCreate(1); for (const down of [true, false]) { const e = $.CGEventCreateKeyboardEvent(s, 9, down); $.CGEventSetFlags(e, 0x100000); $.CGEventPost(0, e); }';

const WIN_SCRIPT =
  "Add-Type -AssemblyName System.Windows.Forms; $i=0; while ([System.Windows.Forms.Control]::ModifierKeys -ne 'None' -and $i -lt 100) { Start-Sleep -Milliseconds 20; $i++ }; [System.Windows.Forms.SendKeys]::SendWait('^v')";

/**
 * Build the OS command and arguments to wait for modifier release and send paste.
 * @param {string} [platform]
 * @returns {{ cmd: string, args: string[] }}
 */
function pasteCommand(platform = process.platform) {
  if (platform === 'darwin') {
    return {
      cmd: 'osascript',
      args: ['-l', 'JavaScript', '-e', MAC_SCRIPT],
    };
  }
  if (platform === 'win32') {
    return {
      cmd: 'powershell.exe',
      args: ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', WIN_SCRIPT],
    };
  }
  throw new Error(`Unsupported platform: ${platform}`);
}

/**
 * Execute the platform paste keystroke command without showing a console window.
 * @param {string} [platform]
 * @param {Function} [execFileImpl]
 * @returns {Promise<void>}
 */
function sendPaste(platform = process.platform, execFileImpl = execFile) {
  return new Promise((resolve, reject) => {
    const { cmd, args } = pasteCommand(platform);
    execFileImpl(cmd, args, { windowsHide: true, timeout: 10000 }, (err) => {
      if (err) {
        reject(err);
        return;
      }
      resolve();
    });
  });
}

module.exports = { pasteCommand, sendPaste };
