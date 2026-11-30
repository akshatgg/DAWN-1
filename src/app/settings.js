'use strict';

const fs = require('node:fs');
const path = require('node:path');

const SETTINGS_FILE = 'settings.json';

/**
 * Return default application settings for the given platform.
 * @param {string} [platform]
 * @returns {{ shortcut: string, medium: boolean, openAtLogin: boolean, autoFormat: boolean }}
 */
function defaultSettings(platform = process.platform) {
  return {
    shortcut: platform === 'darwin' ? 'Control+Command+V' : 'Control+Alt+Shift+V',
    medium: false,
    openAtLogin: false,
    autoFormat: true,
  };
}

/**
 * Load settings from `<dir>/settings.json`, falling back to platform defaults
 * when the file is missing or corrupt.
 * @param {string} dir
 * @param {string} [platform]
 * @returns {{ shortcut: string, medium: boolean, openAtLogin: boolean, autoFormat: boolean }}
 */
function loadSettings(dir, platform = process.platform) {
  const defaults = defaultSettings(platform);
  try {
    const raw = fs.readFileSync(path.join(dir, SETTINGS_FILE), 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return defaults;
    }
    return { ...defaults, ...parsed };
  } catch {
    return defaults;
  }
}

/**
 * Save settings as formatted JSON to `<dir>/settings.json`, creating `dir` if needed.
 * @param {string} dir
 * @param {object} settings
 */
function saveSettings(dir, settings) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, SETTINGS_FILE), `${JSON.stringify(settings, null, 2)}\n`, 'utf8');
}

module.exports = { defaultSettings, loadSettings, saveSettings };
