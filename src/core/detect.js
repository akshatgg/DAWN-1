'use strict';

const { Marked } = require('marked');

const OURS_MARKER = 'data-clean-paste="1"';
const TERMINAL_CHAR_RE = /^\s*[┌└├│▎⏺●⎿]|┼/m;
const HTML_TAG_RE = /<(?:h[1-6]|p|table|ul|ol|li|strong|b|em|a|blockquote)(?=[\s>/])/i;
const LIST_MARKER_RE = /^[ \t]*(?:[-*+]|\d+[.)])[ \t]+/;

const lexer = new Marked({ gfm: true });

/**
 * Return true if a marked token or any of its descendants is a `code` block token.
 * @param {object} token
 * @returns {boolean}
 */
function hasCodeToken(token) {
  if (!token) return false;
  if (token.type === 'code') return true;
  if (Array.isArray(token.items)) {
    return token.items.some(hasCodeToken);
  }
  if (Array.isArray(token.tokens)) {
    return token.tokens.some(hasCodeToken);
  }
  return false;
}

/**
 * Recursively rebuild raw text from marked tokens while dropping every `code` token.
 * Preserves exact raw text for subtrees that contain no code blocks so indentation is kept.
 * @param {Array<object>} tokens
 * @returns {string}
 */
function stripCodeFromTokens(tokens) {
  let out = '';
  for (const token of tokens) {
    if (token.type === 'code') {
      continue;
    }
    if (!hasCodeToken(token)) {
      out += token.raw || '';
      continue;
    }
    if (token.type === 'list' && Array.isArray(token.items)) {
      for (const item of token.items) {
        if (!hasCodeToken(item)) {
          out += item.raw || '';
          continue;
        }
        const markerMatch = (item.raw || '').match(LIST_MARKER_RE);
        if (markerMatch) {
          out += markerMatch[0];
        }
        out += stripCodeFromTokens(item.tokens || []);
      }
      continue;
    }
    if (Array.isArray(token.tokens)) {
      out += stripCodeFromTokens(token.tokens);
      continue;
    }
    out += token.raw || '';
  }
  return out;
}

/**
 * Strip all fenced and indented code blocks from Markdown text via `marked.lexer`.
 * @param {string} text
 * @returns {string}
 */
function stripCodeBlocks(text) {
  if (text.trim() === '') {
    return '';
  }
  return stripCodeFromTokens(lexer.lexer(text));
}

/**
 * Return true if `text` has at least two indented non-empty lines (skipping the first
 * non-empty line when its indent is 0) and every remaining non-empty line starts with
 * at least two spaces.
 * @param {string} text
 * @returns {boolean}
 */
function isUniformlyIndented(text) {
  const nonEmpty = text.split(/\r?\n/).filter((line) => line.trim() !== '');
  if (nonEmpty.length === 0) {
    return false;
  }
  const lines = !nonEmpty[0].startsWith(' ') ? nonEmpty.slice(1) : nonEmpty;
  return lines.length >= 2 && lines.every((line) => line.startsWith('  '));
}

/**
 * Classify clipboard content into one of the supported input kinds.
 * @param {{ text?: string, html?: string }} [input]
 * @returns {'ours' | 'empty' | 'terminal' | 'html' | 'markdown'}
 */
function detectSource(input = {}) {
  const text = typeof input.text === 'string' ? input.text : '';
  const html = typeof input.html === 'string' ? input.html : '';

  if (html.includes(OURS_MARKER)) {
    return 'ours';
  }
  if (text.trim() === '' && html.trim() === '') {
    return 'empty';
  }
  if (HTML_TAG_RE.test(html)) {
    return 'html';
  }

  const codeStripped = stripCodeBlocks(text);
  if (TERMINAL_CHAR_RE.test(codeStripped) || isUniformlyIndented(codeStripped)) {
    return 'terminal';
  }

  return 'markdown';
}

module.exports = { detectSource };
