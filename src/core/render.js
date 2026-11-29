'use strict';

const { Marked } = require('marked');

/**
 * Escape HTML special characters so raw HTML or text cannot be interpreted as markup.
 * @param {string} str
 * @returns {string}
 */
function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Convert a Markdown table into an aligned plain-text table.
 * @param {string} tableMarkdown
 * @returns {string}
 */
function tableToText(tableMarkdown) {
  const tokens = baseMarked.lexer(String(tableMarkdown || ''));
  const table = tokens.find((t) => t.type === 'table');
  if (!table) {
    return String(tableMarkdown || '').trim();
  }

  const headerCells = table.header.map((cell) => cell.text.trim());
  const bodyRows = table.rows.map((row) => row.map((cell) => cell.text.trim()));
  const colCount = Math.max(
    headerCells.length,
    ...bodyRows.map((row) => row.length)
  );

  const widths = Array.from({ length: colCount }, (_, col) => {
    const headerLen = (headerCells[col] || '').length;
    const bodyMax = bodyRows.reduce(
      (max, row) => Math.max(max, (row[col] || '').length),
      0
    );
    return Math.max(headerLen, bodyMax);
  });

  const formatRow = (cells) =>
    widths
      .map((width, col) => (cells[col] || '').padEnd(width))
      .join(' | ')
      .trimEnd();

  const separator = widths.map((width) => '-'.repeat(width)).join('-+-');
  const lines = [formatRow(headerCells), separator, ...bodyRows.map(formatRow)];
  return lines.join('\n');
}

const SAFE_URL_RE = /^(https?:|mailto:|#|\/)/i;

/**
 * Render inline tokens (or fallback text) as plain escaped text when a link/image URL is unsafe.
 * @param {object} parser
 * @param {Array<object> | undefined} tokens
 * @param {string | undefined} fallback
 * @returns {string}
 */
function renderSafeFallbackText(parser, tokens, fallback) {
  const plain = tokens ? parser.parseInline(tokens, parser.textRenderer) : fallback || '';
  return escapeHtml(plain);
}

function createRenderer(tablesMode) {
  const renderer = {
    html({ text }) {
      return escapeHtml(text);
    },
    link({ href, text, tokens }) {
      if (!SAFE_URL_RE.test(String(href || '').trim())) {
        return renderSafeFallbackText(this.parser, tokens, text);
      }
      return false;
    },
    image({ href, text, tokens }) {
      if (!SAFE_URL_RE.test(String(href || '').trim())) {
        return renderSafeFallbackText(this.parser, tokens, text);
      }
      return false;
    },
    code({ text, lang, escaped }) {
      const langString = (lang || '').trim().match(/^\S+/)?.[0];
      const clean = text.replace(/\n$/, '');
      const content = escaped ? clean : escapeHtml(clean);
      if (!langString) {
        return `<pre><code>${content}</code></pre>\n`;
      }
      return `<pre><code class="language-${escapeHtml(langString)}">${content}</code></pre>\n`;
    },
  };

  if (tablesMode === 'text') {
    renderer.table = (token) =>
      `<pre><code>${escapeHtml(tableToText(token.raw))}</code></pre>\n`;
  }

  return renderer;
}

const baseMarked = new Marked({ gfm: true });
const mdHtmlTables = new Marked({ gfm: true, renderer: createRenderer('html') });
const mdTextTables = new Marked({ gfm: true, renderer: createRenderer('text') });

/**
 * Render Markdown to clean semantic HTML wrapped in the clean-paste marker div.
 * @param {string} markdown
 * @param {{ tables?: 'html' | 'text' }} [opts]
 * @returns {string}
 */
function renderHtml(markdown, opts = {}) {
  const parser = opts && opts.tables === 'text' ? mdTextTables : mdHtmlTables;
  const body = parser.parse(String(markdown || '')).trim();
  return `<div data-clean-paste="1">${body}</div>`;
}

module.exports = { renderHtml, tableToText };
