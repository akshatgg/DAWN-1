'use strict';

const OURS_MARKER = 'data-clean-paste="1"';
const FENCED_CODE_RE = /^```[\s\S]*?^```/gm;
const TERMINAL_CHAR_RE = /[┌└├┼]|^\s*[⏺▎⎿]/m;
const HTML_TAG_RE = /<(?:h[1-6]|p|table|ul|ol|li|pre|code|strong|b|em|a|blockquote)(?=[\s>/])/i;

/**
 * Return true if `text` has at least two non-empty lines and every non-empty
 * line begins with at least two spaces (typical terminal copy indentation).
 * @param {string} text
 * @returns {boolean}
 */
function isUniformlyIndented(text) {
  const nonEmpty = text.split(/\r?\n/).filter((line) => line.trim() !== '');
  return nonEmpty.length >= 2 && nonEmpty.every((line) => line.startsWith('  '));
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

  const withoutFences = text.replace(FENCED_CODE_RE, '');
  if (TERMINAL_CHAR_RE.test(withoutFences) || isUniformlyIndented(text)) {
    return 'terminal';
  }

  if (HTML_TAG_RE.test(html)) {
    return 'html';
  }

  return 'markdown';
}

module.exports = { detectSource };
