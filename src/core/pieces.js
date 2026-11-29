'use strict';

const { Marked } = require('marked');

const lexer = new Marked({ gfm: true });
const MAX_TABLE_HEADER_LEN = 40;

/**
 * Extract plain display text from marked inline tokens (stripping code/emphasis/link markup).
 * @param {Array<object> | undefined} tokens
 * @param {string} [fallback]
 * @returns {string}
 */
function extractPlainText(tokens, fallback = '') {
  if (!Array.isArray(tokens)) {
    return String(fallback || '')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/`+/g, '')
      .replace(/\*\*|__|\*|_/g, '');
  }
  return tokens
    .map((t) => {
      if (Array.isArray(t.tokens)) {
        return extractPlainText(t.tokens, t.text);
      }
      if (t.type === 'image') return t.text || '';
      if (t.type === 'br') return ' ';
      return t.text ?? t.raw ?? '';
    })
    .join('');
}

/**
 * Build a truncated table header summary from a marked table token.
 * @param {object} token
 * @returns {string}
 */
function formatTableHeader(token) {
  const joined = (token.header || [])
    .map((cell) => extractPlainText(cell.tokens, cell.text).trim())
    .join(' · ');
  if (joined.length <= MAX_TABLE_HEADER_LEN) {
    return joined;
  }
  return `${joined.slice(0, MAX_TABLE_HEADER_LEN)}…`;
}

/**
 * Collect the trimmed markdown for a heading token and all following tokens
 * until the next heading of the same or higher level.
 * @param {Array<object>} tokens
 * @param {number} startIndex
 * @returns {string}
 */
function extractSectionMarkdown(tokens, startIndex) {
  const startDepth = tokens[startIndex].depth;
  const parts = [tokens[startIndex].raw];

  for (let i = startIndex + 1; i < tokens.length; i += 1) {
    const next = tokens[i];
    if (next.type === 'heading' && next.depth <= startDepth) {
      break;
    }
    parts.push(next.raw);
  }

  return parts.join('').trim();
}

/**
 * Determine the kind of the whole-reply piece when the input is a single lone block.
 * @param {Array<object>} tokens
 * @returns {'all' | 'table' | 'code'}
 */
function detectAllPieceKind(tokens) {
  const contentTokens = tokens.filter((t) => t.type !== 'space');
  if (contentTokens.length !== 1) {
    return 'all';
  }
  const sole = contentTokens[0];
  if (sole.type === 'table') {
    return 'table';
  }
  if (sole.type === 'code' && sole.codeBlockStyle !== 'indented') {
    return 'code';
  }
  return 'all';
}

/**
 * Split Markdown into pickable pieces: whole reply plus top-level tables,
 * sections (h1-h3), and fenced code blocks in document order.
 * @param {string} markdown
 * @returns {Array<{ id: string, kind: 'all' | 'section' | 'table' | 'code', label: string, markdown: string }>}
 */
function splitPieces(markdown) {
  if (typeof markdown !== 'string' || markdown.trim() === '') {
    return [];
  }

  const trimmedInput = markdown.trim();
  const tokens = lexer.lexer(markdown);
  const pieces = [
    {
      id: 'all',
      kind: detectAllPieceKind(tokens),
      label: 'Whole reply',
      markdown,
    },
  ];
  const counts = { section: 0, table: 0, code: 0 };

  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];

    if (token.type === 'heading' && token.depth >= 1 && token.depth <= 3) {
      const sectionMd = extractSectionMarkdown(tokens, i);
      if (sectionMd === trimmedInput) {
        continue;
      }
      counts.section += 1;
      const headingLabel = extractPlainText(token.tokens, token.text).trim();
      pieces.push({
        id: `section-${counts.section}`,
        kind: 'section',
        label: `Section: ${headingLabel}`,
        markdown: sectionMd,
      });
    } else if (token.type === 'table') {
      const tableMd = token.raw.trim();
      if (tableMd === trimmedInput) {
        continue;
      }
      counts.table += 1;
      pieces.push({
        id: `table-${counts.table}`,
        kind: 'table',
        label: `Table ${counts.table}: ${formatTableHeader(token)}`,
        markdown: tableMd,
      });
    } else if (token.type === 'code' && token.codeBlockStyle !== 'indented') {
      const codeMd = token.raw.trim();
      if (codeMd === trimmedInput) {
        continue;
      }
      counts.code += 1;
      const lang = (token.lang || '').trim().match(/^\S+/)?.[0] || 'text';
      const lineCount = token.text.split('\n').length;
      const unit = lineCount === 1 ? 'line' : 'lines';
      pieces.push({
        id: `code-${counts.code}`,
        kind: 'code',
        label: `Code: ${lang} (${lineCount} ${unit})`,
        markdown: codeMd,
      });
    }
  }

  return pieces;
}

module.exports = { splitPieces };
