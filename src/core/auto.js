'use strict';

const { detectSource } = require('./detect');
const { htmlToMarkdown } = require('./html-to-markdown');
const { repairTerminal } = require('./terminal-repair');
const { renderHtml } = require('./render');

const MAX_AUTO_LENGTH = 200000;
const AI_HTML_CLASS_RE = /class="[^"]*\b(markdown|prose|standard-markdown|font-claude-message)\b/;
const MD_HEADING_RE = /^#{1,6} /m;
const MD_FENCE_RE = /^[ \t]*```/m;
const MD_BOLD_RE = /\*\*[^*\n]+\*\*/;
const MD_LINK_RE = /\[[^\]\n]+\]\([^)\s]+\)/;
const MD_LIST_LINE_RE = /^\s*(?:[-*+]|\d+[.)]) /;
const MD_TABLE_LINE_RE = /^\|.*\|\s*$/;

/**
 * Return true if plain text has enough Markdown structure to warrant auto-formatting.
 * @param {string} text
 * @returns {boolean}
 */
function hasMarkdownStructure(text) {
  const normalized = text.replace(/\r\n?/g, '\n');
  if (
    MD_HEADING_RE.test(normalized) ||
    MD_FENCE_RE.test(normalized) ||
    MD_BOLD_RE.test(normalized) ||
    MD_LINK_RE.test(normalized)
  ) {
    return true;
  }

  const lines = normalized.split('\n');
  let listLines = 0;
  let tableLines = 0;
  for (const line of lines) {
    if (MD_LIST_LINE_RE.test(line)) {
      listLines += 1;
      if (listLines >= 2) return true;
    }
    if (MD_TABLE_LINE_RE.test(line)) {
      tableLines += 1;
      if (tableLines >= 2) return true;
    }
  }
  return false;
}

/**
 * Convert clipboard content into clean HTML if it looks like an AI answer,
 * keeping the original plain text unchanged.
 * @param {{ text?: string, html?: string, medium?: boolean }} [input]
 * @returns {{ html: string, text: string } | null}
 */
function autoConvert({ text = '', html = '', medium = false } = {}) {
  const rawText = typeof text === 'string' ? text : '';
  const rawHtml = typeof html === 'string' ? html : '';

  if (rawText.length > MAX_AUTO_LENGTH) {
    return null;
  }

  const source = detectSource({ text: rawText, html: rawHtml });
  if (source === 'ours' || source === 'empty') {
    return null;
  }

  const tables = medium ? 'text' : 'html';

  if (source === 'terminal') {
    const md = repairTerminal(rawText);
    if (!md) return null;
    return { html: renderHtml(md, { tables }), text: rawText };
  }

  if (source === 'html') {
    if (!AI_HTML_CLASS_RE.test(rawHtml)) {
      return null;
    }
    const md = htmlToMarkdown(rawHtml);
    if (!md) return null;
    return { html: renderHtml(md, { tables }), text: rawText };
  }

  if (source === 'markdown') {
    if (rawHtml.trim() !== '' || !hasMarkdownStructure(rawText)) {
      return null;
    }
    return { html: renderHtml(rawText, { tables }), text: rawText };
  }

  return null;
}

module.exports = { autoConvert };
