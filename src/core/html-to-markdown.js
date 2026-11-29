'use strict';

const TurndownService = require('turndown');
const { gfm } = require('turndown-plugin-gfm');

const REMOVED_TAGS = [
  'button',
  'svg',
  'style',
  'script',
  'noscript',
  'nav',
  'meta',
  'title',
];

const FORBIDDEN_LABEL_ANCESTORS = new Set([
  'P',
  'LI',
  'TD',
  'TH',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'A',
  'CODE',
  'PRE',
  'STRONG',
  'EM',
  'BLOCKQUOTE',
]);

const LABEL_TEXT_RE = /^[\w+#-]{1,20}$/;
const LANGUAGE_CLASS_RE = /(?:^|\s)language-([\w+#.-]+)/;
const MAX_LABEL_ANCESTOR_DEPTH = 3;
const KATEX_ANNOTATION_SELECTOR = 'annotation[encoding="application/x-tex"]';

/**
 * Extract TeX source from a KaTeX container, or null if absent.
 * @param {Element} node
 * @returns {string | null}
 */
function extractKatexTex(node) {
  const annotation = node.querySelector(KATEX_ANNOTATION_SELECTOR);
  return annotation ? annotation.textContent.trim() : null;
}

/**
 * Extract the language name from an element's `language-xxx` class.
 * @param {Element} el
 * @returns {string}
 */
function extractLanguage(el) {
  const className = (el && el.getAttribute && el.getAttribute('class')) || '';
  const match = className.match(LANGUAGE_CLASS_RE);
  return match ? match[1] : '';
}

/**
 * Return true if any element ancestor of `node` is in FORBIDDEN_LABEL_ANCESTORS.
 * @param {Node} node
 * @returns {boolean}
 */
function hasForbiddenLabelAncestor(node) {
  let parent = node.parentNode;
  while (parent && parent.nodeType === 1) {
    if (FORBIDDEN_LABEL_ANCESTORS.has(parent.nodeName)) {
      return true;
    }
    parent = parent.parentNode;
  }
  return false;
}

/**
 * Find the closest ancestor within MAX_LABEL_ANCESTOR_DEPTH levels containing a `<pre>`.
 * @param {Node} node
 * @returns {Element | null}
 */
function findPreContainer(node) {
  let ancestor = node.parentNode;
  for (let depth = 0; depth < MAX_LABEL_ANCESTOR_DEPTH && ancestor && ancestor.nodeType === 1; depth += 1) {
    if (ancestor.querySelector('pre')) {
      return ancestor;
    }
    ancestor = ancestor.parentNode;
  }
  return null;
}

/**
 * Build the fence string (at least 3 backticks, longer if code contains fences).
 * @param {string} code
 * @returns {string}
 */
function fenceFor(code) {
  const matches = code.match(/^`{3,}/gm);
  if (!matches) {
    return '```';
  }
  const maxLen = matches.reduce((max, run) => Math.max(max, run.length), 2);
  return '`'.repeat(maxLen + 1);
}

/**
 * Create a configured TurndownService instance for AI web selection HTML.
 * @returns {TurndownService}
 */
function createTurndown() {
  const service = new TurndownService({
    headingStyle: 'atx',
    codeBlockStyle: 'fenced',
    bulletListMarker: '-',
    emDelimiter: '*',
    strongDelimiter: '**',
  });

  service.use(gfm);
  service.remove(REMOVED_TAGS);

  service.addRule('pre', {
    filter: 'pre',
    replacement(_content, node) {
      const codeEl = node.querySelector('code');
      const target = codeEl || node;
      const lang = codeEl ? extractLanguage(codeEl) : '';
      const code = target.textContent.replace(/\r\n/g, '\n').replace(/\n+$/, '');
      const fence = fenceFor(code);
      return `\n\n${fence}${lang}\n${code}\n${fence}\n\n`;
    },
  });

  service.addRule('languageLabel', {
    filter(node) {
      if (node.nodeName !== 'DIV' && node.nodeName !== 'SPAN') {
        return false;
      }
      if (!node.children || node.children.length > 0) {
        return false;
      }
      const text = node.textContent.trim();
      if (!LABEL_TEXT_RE.test(text) || hasForbiddenLabelAncestor(node)) {
        return false;
      }
      const container = findPreContainer(node);
      if (!container) {
        return false;
      }
      const codes = container.querySelectorAll('pre code[class*="language-"]');
      if (codes.length !== 1) {
        return false;
      }
      const lang = extractLanguage(codes[0]);
      return lang !== '' && lang.toLowerCase() === text.toLowerCase();
    },
    replacement() {
      return '';
    },
  });

  service.addRule('katexInline', {
    filter(node) {
      return Boolean(
        node.classList &&
          node.classList.contains('katex') &&
          !node.closest('.katex-display') &&
          extractKatexTex(node) !== null
      );
    },
    replacement(_content, node) {
      return `$${extractKatexTex(node)}$`;
    },
  });

  service.addRule('katexDisplay', {
    filter(node) {
      return Boolean(
        node.classList &&
          node.classList.contains('katex-display') &&
          extractKatexTex(node) !== null
      );
    },
    replacement(_content, node) {
      return `\n\n$$\n${extractKatexTex(node)}\n$$\n\n`;
    },
  });

  service.addRule('listItem', {
    filter: 'li',
    replacement(content, node, options) {
      let prefix = `${options.bulletListMarker} `;
      const parent = node.parentNode;
      if (parent && parent.nodeName === 'OL') {
        const start = parent.getAttribute('start');
        const items = Array.from(parent.children).filter((c) => c.nodeName === 'LI');
        const index = items.indexOf(node);
        prefix = `${start ? Number(start) + index : index + 1}. `;
      }
      const indent = ' '.repeat(prefix.length);
      const trimmed = content.trim().replace(/\n([^\n])/g, `\n${indent}$1`);
      return `${prefix}${trimmed}${node.nextSibling ? '\n' : ''}`;
    },
  });

  return service;
}

const turndownService = createTurndown();

/**
 * Convert copied site HTML into clean, trimmed Markdown.
 * @param {string} html
 * @returns {string}
 */
function htmlToMarkdown(html) {
  if (typeof html !== 'string' || html.trim() === '') {
    return '';
  }
  return turndownService
    .turndown(html)
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

module.exports = { htmlToMarkdown };
