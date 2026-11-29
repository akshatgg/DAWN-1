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
 * Normalise an element's inline `style` attribute by stripping whitespace and lowercasing.
 * @param {Element} node
 * @returns {string}
 */
function normaliseInlineStyle(node) {
  const raw = (node && node.getAttribute && node.getAttribute('style')) || '';
  return raw.replace(/\s+/g, '').toLowerCase();
}

/**
 * Collapse runs of 3+ newlines outside fenced code blocks down to `\n\n`.
 * @param {string} markdown
 * @returns {string}
 */
function collapseBlankLinesOutsideFences(markdown) {
  const lines = markdown.split('\n');
  const out = [];
  let fenceChar = null;
  let fenceLen = 0;
  let emptyRun = 0;

  for (const line of lines) {
    if (fenceChar) {
      out.push(line);
      const closeMatch = line.match(/^[ \t]*([`~]{3,})[ \t]*$/);
      if (closeMatch && closeMatch[1][0] === fenceChar && closeMatch[1].length >= fenceLen) {
        fenceChar = null;
        fenceLen = 0;
        emptyRun = 0;
      }
      continue;
    }

    const openMatch = line.match(/^[ \t]*(`{3,}|~{3,})(.*)$/);
    if (openMatch && !(openMatch[1][0] === '`' && openMatch[2].includes('`'))) {
      fenceChar = openMatch[1][0];
      fenceLen = openMatch[1].length;
      emptyRun = 0;
      out.push(line);
      continue;
    }

    if (line === '') {
      emptyRun += 1;
      if (emptyRun <= 1) {
        out.push(line);
      }
    } else {
      emptyRun = 0;
      out.push(line);
    }
  }

  return out.join('\n');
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

  service.addRule('tableCell', {
    filter: ['th', 'td'],
    replacement(content, node) {
      const siblings =
        node.parentNode && node.parentNode.children
          ? Array.from(node.parentNode.children).filter(
              (child) => child.nodeName === 'TD' || child.nodeName === 'TH'
            )
          : [];
      const index = siblings.indexOf(node);
      const prefix = index <= 0 ? '| ' : ' ';
      const cleaned = content.trim().replace(/\n+/g, ' ').replace(/\|/g, '\\|');
      return `${prefix}${cleaned} |`;
    },
  });

  service.addRule('docsBoldWrapper', {
    filter(node) {
      if (node.nodeName !== 'B' && node.nodeName !== 'STRONG') {
        return false;
      }
      const id = (node.getAttribute && node.getAttribute('id')) || '';
      const style = normaliseInlineStyle(node);
      return (
        id.startsWith('docs-internal-guid') ||
        /(?:^|;)font-weight:normal(?:;|$)/.test(style)
      );
    },
    replacement(content) {
      return content;
    },
  });

  service.addRule('styledSpan', {
    filter(node) {
      if (node.nodeName !== 'SPAN') {
        return false;
      }
      const style = normaliseInlineStyle(node);
      return (
        /(?:^|;)font-weight:(?:700|bold)(?:;|$)/.test(style) ||
        /(?:^|;)font-style:italic(?:;|$)/.test(style)
      );
    },
    replacement(content, node) {
      if (!content.trim()) {
        return content;
      }
      const style = normaliseInlineStyle(node);
      let result = content;
      if (/(?:^|;)font-style:italic(?:;|$)/.test(style)) {
        result = `*${result}*`;
      }
      if (/(?:^|;)font-weight:(?:700|bold)(?:;|$)/.test(style)) {
        result = `**${result}**`;
      }
      return result;
    },
  });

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
  return collapseBlankLinesOutsideFences(turndownService.turndown(html)).trim();
}

module.exports = { htmlToMarkdown };
