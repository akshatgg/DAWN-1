'use strict';

const { detectSource } = require('./detect');
const { htmlToMarkdown } = require('./html-to-markdown');
const { repairTerminal } = require('./terminal-repair');
const { splitPieces } = require('./pieces');
const { renderHtml } = require('./render');

/**
 * Detect clipboard source, normalise it to Markdown, and split into pieces.
 * @param {{ text?: string, html?: string }} [input]
 * @returns {{ source: string, markdown: string, pieces: Array<object>, error?: string }}
 */
function prepare(input = {}) {
  const text = typeof input.text === 'string' ? input.text.replace(/\r\n?/g, '\n') : '';
  const html = typeof input.html === 'string' ? input.html : '';
  const source = detectSource({ text, html });

  if (source === 'empty') {
    return { source: 'empty', markdown: '', pieces: [] };
  }

  try {
    let markdown;
    if (source === 'html') {
      markdown = htmlToMarkdown(html);
    } else if (source === 'terminal') {
      markdown = repairTerminal(text);
    } else {
      markdown = text;
    }

    return { source, markdown, pieces: splitPieces(markdown) };
  } catch (err) {
    return {
      source: 'markdown',
      markdown: text,
      pieces: splitPieces(text),
      error: err && err.message ? err.message : String(err),
    };
  }
}

/**
 * Render a chosen piece for the clipboard according to Medium mode settings.
 * @param {{ kind: string, markdown: string }} piece
 * @param {{ medium?: boolean }} [opts]
 * @returns {{ html: string | null, text: string, imageTableMarkdown?: string }}
 */
function buildOutput(piece, opts = {}) {
  const medium = Boolean(opts && opts.medium);
  if (medium && piece.kind === 'table') {
    return {
      html: null,
      text: piece.markdown,
      imageTableMarkdown: piece.markdown,
    };
  }

  return {
    html: renderHtml(piece.markdown, { tables: medium ? 'text' : 'html' }),
    text: piece.markdown,
  };
}

module.exports = { prepare, buildOutput };
