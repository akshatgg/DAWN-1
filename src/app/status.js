'use strict';

const DARWIN_MODIFIERS = {
  control: '⌃',
  ctrl: '⌃',
  command: '⌘',
  cmd: '⌘',
  super: '⌘',
  meta: '⌘',
  commandorcontrol: '⌘',
  cmdorctrl: '⌘',
  alt: '⌥',
  option: '⌥',
  altgr: '⌥',
  shift: '⇧',
};

const OTHER_CONTROL_ALIASES = new Set([
  'control',
  'ctrl',
  'commandorcontrol',
  'cmdorctrl',
]);

/**
 * Format an Electron accelerator string for display on the given platform.
 * @param {string} shortcut
 * @param {string} platform
 * @returns {string}
 */
function formatShortcutLabel(shortcut, platform) {
  const parts = String(shortcut || '')
    .split('+')
    .map((part) => part.trim())
    .filter(Boolean);

  if (platform === 'darwin') {
    return parts
      .map((part) => DARWIN_MODIFIERS[part.toLowerCase()] || part.toUpperCase())
      .join('');
  }

  return parts
    .map((part) => {
      if (OTHER_CONTROL_ALIASES.has(part.toLowerCase())) {
        return 'Ctrl';
      }
      return part.length === 1 ? part.toUpperCase() : part;
    })
    .join('+');
}

/**
 * Build the view model for the status window.
 * @param {{ platform: string, shortcut: string, accessibilityTrusted: boolean }} opts
 * @returns {{ title: string, shortcutLabel: string, steps: string[], permission: { needed: boolean, ok: boolean, label: string } }}
 */
function buildStatus({ platform, shortcut, accessibilityTrusted }) {
  const shortcutLabel = formatShortcutLabel(shortcut, platform);

  const permission = platform === 'darwin'
    ? {
        needed: true,
        ok: Boolean(accessibilityTrusted),
        label: accessibilityTrusted
          ? 'Accessibility permission is on'
          : 'Turn on Accessibility for Clean Paste so it can paste for you',
      }
    : {
        needed: false,
        ok: true,
        label: '',
      };

  return {
    title: 'Clean Paste is running',
    shortcutLabel,
    steps: [
      'Copy an AI answer (or select part of it) as usual',
      'Click where you want it — Notion, Confluence, Medium',
      `Press ${shortcutLabel} instead of normal paste`,
    ],
    permission,
  };
}

module.exports = { buildStatus };
