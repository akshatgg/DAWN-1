'use strict';

const OPEN_TABLE_SEP_RE = /^─[─┼]*$/;
const BOX_MID_BORDER_RE = /^├[─┼┬┴┤]+$/;
const LIST_ITEM_RE = /^(\s*)([-*•]|\d+[.)])\s+(.*)$/;
const STATUS_MARKER_RE = /^(\s*)[⏺●⎿] /;
const HEADING_MAX_LEN = 60;
const HEADING_PUNCT_RE = /[.,:;!?]$/;

/**
 * Count leading space characters on a line.
 * @param {string} line
 * @returns {number}
 */
function countLeadingSpaces(line) {
  const match = line.match(/^ */);
  return match ? match[0].length : 0;
}

/**
 * Normalise raw terminal screen text into dedented lines ready for block parsing.
 * @param {string} text
 * @returns {Array<string>}
 */
function preprocessLines(text) {
  const cleaned = text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.trimEnd())
    .filter((line) => !line.trim().startsWith('✻'))
    .map((line) => line.replace(STATUS_MARKER_RE, '$1  '));

  const minIndent = cleaned.reduce((min, line, index) => {
    if (line.length === 0) return min;
    const indent = countLeadingSpaces(line);
    if ((index === 0 && indent === 0) || /^> /.test(line)) return min;
    return Math.min(min, indent);
  }, Infinity);

  if (!Number.isFinite(minIndent) || minIndent === 0) {
    return cleaned;
  }
  return cleaned.map((line) =>
    line.length > 0 ? line.slice(Math.min(countLeadingSpaces(line), minIndent)) : ''
  );
}

/**
 * Count occurrences of the vertical box bar `│` in a line.
 * @param {string} line
 * @returns {number}
 */
function countPipes(line) {
  let count = 0;
  for (let i = 0; i < line.length; i += 1) {
    if (line[i] === '│') {
      count += 1;
    }
  }
  return count;
}

/**
 * Return true if `line` is an agy open-table `─┼─` header separator.
 * @param {string} line
 * @returns {boolean}
 */
function isOpenTableSep(line) {
  const trimmed = line.trim();
  return trimmed.includes('┼') && OPEN_TABLE_SEP_RE.test(trimmed);
}

/**
 * Return true if `lines[index]` starts a box-drawn table (full or partial).
 * @param {Array<string>} lines
 * @param {number} index
 * @returns {boolean}
 */
function isBoxTableStart(lines, index) {
  const trimmed = lines[index].trim();
  if (trimmed.startsWith('┌') || BOX_MID_BORDER_RE.test(trimmed)) {
    return true;
  }
  return trimmed.startsWith('│') && countPipes(trimmed) >= 2;
}

/**
 * Return true if `lines[index]` starts an agy-style open table.
 * @param {Array<string>} lines
 * @param {number} index
 * @returns {boolean}
 */
function isOpenTableStart(lines, index) {
  const line = lines[index];
  if (line === '' || !line.includes('│') || index + 1 >= lines.length) {
    return false;
  }
  if (isOpenTableSep(lines[index + 1])) {
    return true;
  }
  if (line.trim().startsWith('│')) {
    return false;
  }
  const next = lines[index + 1];
  return next !== '' && countPipes(next) === countPipes(line);
}

/**
 * Return true if `line` is a terminal quote line (`▎` or single-`│`).
 * @param {string} line
 * @returns {boolean}
 */
function isQuoteLine(line) {
  const trimmed = line.trim();
  if (trimmed.startsWith('▎')) {
    return true;
  }
  return trimmed.startsWith('│') && trimmed.indexOf('│', 1) === -1;
}

/**
 * Return true if `line` starts a bulleted or numbered list item.
 * @param {string} line
 * @returns {boolean}
 */
function isListLine(line) {
  return LIST_ITEM_RE.test(line);
}

/**
 * Return true if `lines[index]` starts a table, quote, or list block.
 * @param {Array<string>} lines
 * @param {number} index
 * @returns {boolean}
 */
function isBlockBoundary(lines, index) {
  return (
    isBoxTableStart(lines, index) ||
    isOpenTableStart(lines, index) ||
    isQuoteLine(lines[index]) ||
    isListLine(lines[index])
  );
}

/**
 * Pad or copy cell array to `colCount` columns.
 * @param {Array<string>} cells
 * @param {number} colCount
 * @returns {Array<string>}
 */
function padCells(cells, colCount) {
  const result = cells.slice(0, colCount);
  while (result.length < colCount) {
    result.push('');
  }
  return result;
}

/**
 * Merge multiple wrapped lines of one box-table row per column.
 * @param {Array<Array<string>>} rowLines
 * @returns {Array<string>}
 */
function mergeBoxRow(rowLines) {
  const colCount = rowLines.reduce((max, cells) => Math.max(max, cells.length), 0);
  const merged = [];
  for (let col = 0; col < colCount; col += 1) {
    const parts = [];
    for (const cells of rowLines) {
      const value = cells[col] || '';
      if (value !== '') {
        parts.push(value);
      }
    }
    merged.push(parts.join(' '));
  }
  return merged;
}

/**
 * Merge continuation rows (empty first cell) into their preceding body rows.
 * @param {Array<Array<string>>} contentLines
 * @param {number} colCount
 * @returns {Array<Array<string>>}
 */
function buildTableRows(contentLines, colCount) {
  const rows = [];
  for (const rawCells of contentLines) {
    const cells = padCells(rawCells, colCount);
    if (rows.length > 0 && cells[0] === '') {
      const prev = rows[rows.length - 1];
      for (let col = 0; col < colCount; col += 1) {
        if (cells[col] !== '') {
          prev[col] = prev[col] ? `${prev[col]} ${cells[col]}` : cells[col];
        }
      }
    } else {
      rows.push(cells);
    }
  }
  return rows;
}

/**
 * Render header and body rows as a GFM Markdown table.
 * @param {Array<string>} header
 * @param {Array<Array<string>>} rows
 * @returns {string}
 */
function formatGfmTable(header, rows) {
  const escapeCell = (cell) => String(cell).replace(/\|/g, '\\|');
  const formatRow = (cells) => `| ${cells.map(escapeCell).join(' | ')} |`;
  const separator = header.map(() => '---');
  return [formatRow(header), formatRow(separator), ...rows.map(formatRow)].join('\n');
}

/**
 * Parse a box-drawn table starting at `startIndex`, or null if no content lines exist.
 * @param {Array<string>} lines
 * @param {number} startIndex
 * @returns {{ block: string, nextIndex: number } | null}
 */
function parseBoxTable(lines, startIndex) {
  const groups = [];
  let currentGroup = [];
  let index = startIndex;

  while (index < lines.length) {
    const trimmed = lines[index].trim();
    if (trimmed.startsWith('┌')) {
      if (index === startIndex) {
        index += 1;
        continue;
      }
      break;
    }
    if (trimmed.startsWith('└')) {
      index += 1;
      break;
    }
    if (trimmed.startsWith('├')) {
      if (currentGroup.length > 0) {
        groups.push(currentGroup);
        currentGroup = [];
      }
      index += 1;
      continue;
    }
    if (trimmed.startsWith('│') && countPipes(trimmed) >= 2) {
      const cells = trimmed.split('│').slice(1, -1).map((cell) => cell.trim());
      currentGroup.push(cells);
      index += 1;
      continue;
    }
    break;
  }

  if (currentGroup.length > 0) {
    groups.push(currentGroup);
  }
  if (groups.length === 0) {
    return null;
  }

  let header;
  let rows;
  if (groups.length === 1) {
    const merged = buildTableRows(groups[0], groups[0][0].length);
    header = merged[0];
    rows = merged.slice(1);
  } else if (groups.length === 2) {
    header = mergeBoxRow(groups[0]);
    rows = buildTableRows(groups[1], header.length);
  } else {
    header = mergeBoxRow(groups[0]);
    rows = groups.slice(1).map((group) => padCells(mergeBoxRow(group), header.length));
  }

  return { block: formatGfmTable(header, rows), nextIndex: index };
}

/**
 * Parse an agy-style open table starting at `startIndex`.
 * @param {Array<string>} lines
 * @param {number} startIndex
 * @returns {{ block: string, nextIndex: number }}
 */
function parseOpenTable(lines, startIndex) {
  const splitCells = (line) => line.split('│').map((cell) => cell.trim());
  const hasSeparator =
    startIndex + 1 < lines.length && isOpenTableSep(lines[startIndex + 1]);

  if (hasSeparator) {
    const header = splitCells(lines[startIndex]);
    const rawRows = [];
    let index = startIndex + 2;

    while (index < lines.length && lines[index].includes('│')) {
      rawRows.push(splitCells(lines[index]));
      index += 1;
    }

    const rows = buildTableRows(rawRows, header.length);
    return { block: formatGfmTable(header, rows), nextIndex: index };
  }

  const pipeCount = countPipes(lines[startIndex]);
  const rawRows = [];
  let index = startIndex;

  while (
    index < lines.length &&
    lines[index] !== '' &&
    countPipes(lines[index]) === pipeCount
  ) {
    rawRows.push(splitCells(lines[index]));
    index += 1;
  }

  const merged = buildTableRows(rawRows, pipeCount + 1);
  return { block: formatGfmTable(merged[0], merged.slice(1)), nextIndex: index };
}

/**
 * Parse consecutive quote lines starting at `startIndex`.
 * @param {Array<string>} lines
 * @param {number} startIndex
 * @returns {{ block: string, nextIndex: number }}
 */
function parseQuote(lines, startIndex) {
  const parts = [];
  let index = startIndex;

  while (index < lines.length && isQuoteLine(lines[index])) {
    const content = lines[index].trim().slice(1).trim();
    if (content !== '') {
      parts.push(content);
    }
    index += 1;
  }

  const block = parts.length > 0 ? `> ${parts.join(' ')}` : '>';
  return { block, nextIndex: index };
}

/**
 * Parse a list block (with continuations and nested items) starting at `startIndex`.
 * @param {Array<string>} lines
 * @param {number} startIndex
 * @returns {{ block: string, nextIndex: number }}
 */
function parseList(lines, startIndex) {
  const items = [];
  let index = startIndex;

  while (index < lines.length && lines[index] !== '') {
    const match = lines[index].match(LIST_ITEM_RE);
    if (match) {
      const indent = match[1];
      const rawMarker = match[2];
      const marker = rawMarker === '•' || rawMarker === '*' ? '-' : rawMarker;
      items.push({
        indent,
        markerCol: countLeadingSpaces(indent),
        marker,
        text: match[3],
      });
      index += 1;
      continue;
    }

    if (
      isBoxTableStart(lines, index) ||
      isOpenTableStart(lines, index) ||
      isQuoteLine(lines[index])
    ) {
      break;
    }

    const current = items[items.length - 1];
    if (countLeadingSpaces(lines[index]) > current.markerCol) {
      current.text = `${current.text} ${lines[index].trim()}`;
      index += 1;
      continue;
    }

    break;
  }

  const block = items
    .map((item) => `${item.indent}${item.marker} ${item.text}`)
    .join('\n');
  return { block, nextIndex: index };
}

/**
 * Parse a run of non-empty non-special lines as code, heading, or paragraph.
 * @param {Array<string>} lines
 * @param {number} startIndex
 * @returns {{ block: string, nextIndex: number }}
 */
function parsePlainRun(lines, startIndex) {
  let index = startIndex;
  while (
    index < lines.length &&
    lines[index] !== '' &&
    (index === startIndex || !isBlockBoundary(lines, index))
  ) {
    index += 1;
  }

  const run = lines.slice(startIndex, index);
  const indents = run.map(countLeadingSpaces);
  const hasMixedIndent = new Set(indents).size > 1;

  if (indents[0] >= 2 || hasMixedIndent) {
    const minIndent = indents.reduce((min, n) => Math.min(min, n), Infinity);
    const dedented = run.map((line) => line.slice(minIndent));
    return {
      block: `\`\`\`\n${dedented.join('\n')}\n\`\`\``,
      nextIndex: index,
    };
  }

  const isolated =
    run.length === 1 &&
    (startIndex === 0 || lines[startIndex - 1] === '') &&
    (index === lines.length || lines[index] === '');
  if (isolated) {
    const trimmed = run[0].trim();
    if (trimmed.length <= HEADING_MAX_LEN && !HEADING_PUNCT_RE.test(trimmed)) {
      return { block: `### ${trimmed}`, nextIndex: index };
    }
  }

  const paragraph = run.map((line) => line.trim()).join(' ');
  return { block: paragraph, nextIndex: index };
}

/**
 * Repair a terminal-drawn AI reply (Claude Code or agy) into clean Markdown.
 * @param {string} text
 * @returns {string}
 */
function repairTerminal(text) {
  if (typeof text !== 'string' || text.trim() === '') {
    return '';
  }

  const lines = preprocessLines(text);
  const blocks = [];
  let index = 0;

  while (index < lines.length) {
    if (lines[index] === '') {
      index += 1;
      continue;
    }

    let parsed = null;
    if (isBoxTableStart(lines, index)) {
      parsed = parseBoxTable(lines, index);
    } else if (isOpenTableStart(lines, index)) {
      parsed = parseOpenTable(lines, index);
    } else if (isQuoteLine(lines[index])) {
      parsed = parseQuote(lines, index);
    } else if (isListLine(lines[index])) {
      parsed = parseList(lines, index);
    }

    if (!parsed) {
      parsed = parsePlainRun(lines, index);
    }

    blocks.push(parsed.block);
    index = parsed.nextIndex;
  }

  return blocks.join('\n\n');
}

module.exports = { repairTerminal };
