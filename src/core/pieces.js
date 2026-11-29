'use strict';

const { Marked } = require('marked');

const lexer = new Marked({ gfm: true });
const MAX_TABLE_HEADER_LEN = 40;

/**
 * Build a truncated table header summary from a marked table token.
 * @param {object} token
 * @returns {string}
 */
function formatTableHeader(token) {
  const joined = (token.header || [])
    .map((cell) => cell.text.trim())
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
      kind: 'all',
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
      pieces.push({
        id: `section-${counts.section}`,
        kind: 'section',
        label: `Section: ${token.text.trim()}`,
        markdown: sectionMd,
      });
    } else if (token.type === 'table') {
      counts.table += 1;
      pieces.push({
        id: `table-${counts.table}`,
        kind: 'table',
        label: `Table ${counts.table}: ${formatTableHeader(token)}`,
        markdown: token.raw.trim(),
      });
    } else if (token.type === 'code' && token.codeBlockStyle !== 'indented') {
      counts.code += 1;
      const lang = (token.lang || '').trim().match(/^\S+/)?.[0] || 'text';
      const lineCount = token.text.split('\n').length;
      const unit = lineCount === 1 ? 'line' : 'lines';
      pieces.push({
        id: `code-${counts.code}`,
        kind: 'code',
        label: `Code: ${lang} (${lineCount} ${unit})`,
        markdown: token.raw.trim(),
      });
    }
  }

  return pieces;
}

module.exports = { splitPieces };
