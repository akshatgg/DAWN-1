'use strict';

const { prepare, buildOutput } = require('../core/pipeline');

const HTML_PREFIX = '<meta charset="utf-8">';

/**
 * Write formatted HTML and Markdown text to the clipboard.
 * @param {{ write: Function }} clipboard
 * @param {{ html: string, text: string }} out
 */
async function writeFormattedClipboard(clipboard, out) {
  await clipboard.write({
    html: HTML_PREFIX + out.html,
    text: out.text,
  });
}

/**
 * Write a table piece either as a rendered PNG image or as monospace text on failure.
 * @param {object} deps
 * @param {object} piece
 * @param {string} imageTableMarkdown
 */
async function writeTableImageOrFallback(deps, piece, imageTableMarkdown) {
  let image = null;
  try {
    image = await deps.renderTableImage(imageTableMarkdown);
  } catch {
    image = null;
  }

  if (image && !image.isEmpty?.()) {
    await deps.clipboard.write({ image });
    return;
  }

  const fallback = buildOutput({ ...piece, kind: 'all' }, { medium: true });
  deps.notify('Could not draw the table image — pasted it as text');
  await writeFormattedClipboard(deps.clipboard, fallback);
}

/**
 * Run the end-to-end "Paste formatted" flow using injected Electron/platform dependencies.
 * @param {object} deps
 * @returns {Promise<'empty' | 'cancelled' | 'pasted' | 'copied'>}
 */
async function runPasteFlow(deps) {
  const text = await deps.clipboard.readText();
  const html = await deps.clipboard.readHTML();
  const prepared = prepare({ text, html });

  if (prepared.error) {
    deps.notify('Could not convert — pasting the original text');
  }

  if (prepared.pieces.length === 0) {
    deps.notify('Nothing to paste — copy something first');
    return 'empty';
  }

  let choice;
  if (prepared.pieces.length > 1) {
    const pickerPieces = prepared.pieces.map(({ id, kind, label }) => ({ id, kind, label }));
    choice = await deps.showPicker(pickerPieces, deps.settings.medium);
  } else {
    choice = { id: 'all', medium: deps.settings.medium };
  }

  if (!choice) {
    return 'cancelled';
  }

  if (choice.medium !== deps.settings.medium) {
    deps.saveSettings({ ...deps.settings, medium: choice.medium });
  }

  const piece = prepared.pieces.find((p) => p.id === choice.id) || prepared.pieces[0];
  const out = buildOutput(piece, { medium: choice.medium });

  if (out.imageTableMarkdown) {
    await writeTableImageOrFallback(deps, piece, out.imageTableMarkdown);
  } else {
    await writeFormattedClipboard(deps.clipboard, out);
  }

  try {
    await deps.sendPaste();
    return 'pasted';
  } catch {
    const pasteKey = deps.platform === 'darwin' ? 'Cmd+V' : 'Ctrl+V';
    deps.notify(`Formatted — press ${pasteKey} to paste`);
    return 'copied';
  }
}

module.exports = { runPasteFlow };
