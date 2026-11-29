'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { splitPieces } = require('../src/core/pieces');

const source = fs.readFileSync(path.join(__dirname, 'fixtures/source.md'), 'utf8');

test('splits the sample reply into ordered pieces', () => {
  const pieces = splitPieces(source);
  assert.deepEqual(pieces.map((p) => [p.id, p.kind, p.label]), [
    ['all', 'all', 'Whole reply'],
    ['table-1', 'table', 'Table 1: Plan · Price · Best for'],
    ['section-1', 'section', 'Section: Steps'],
    ['code-1', 'code', 'Code: python (2 lines)'],
  ]);
  assert.equal(pieces[0].markdown, source);
});

test('table piece holds the complete table', () => {
  const table = splitPieces(source).find((p) => p.id === 'table-1');
  const lines = table.markdown.split('\n');
  assert.equal(lines.length, 5);
  assert.equal(lines[0], '| Plan | Price | Best for |');
});

test('section runs until the next heading of same or higher level', () => {
  const section = splitPieces(source).find((p) => p.id === 'section-1');
  assert.ok(section.markdown.startsWith('### Steps'));
  assert.ok(section.markdown.includes('```python'));
  assert.ok(section.markdown.endsWith('> A short quote line.'));
});

test('code piece is the fenced block', () => {
  const code = splitPieces(source).find((p) => p.id === 'code-1');
  assert.equal(code.markdown, '```python\ndef hello(name):\n    return f"Hello, {name}!"\n```');
});

test('plain paragraph gives a single piece', () => {
  assert.deepEqual(splitPieces('Just one paragraph.').map((p) => p.id), ['all']);
});

test('empty input gives no pieces', () => {
  assert.deepEqual(splitPieces('   \n '), []);
});

test('numbers tables and truncates long headers', () => {
  const md = '| A | B |\n|---|---|\n| 1 | 2 |\n\ntext\n\n| A very long column header | Another very long header |\n|---|---|\n| x | y |\n\n```\none\n```';
  const pieces = splitPieces(md);
  assert.deepEqual(pieces.map((p) => p.label), [
    'Whole reply',
    'Table 1: A · B',
    'Table 2: A very long column header · Another very…',
    'Code: text (1 line)',
  ]);
});

test('a lone table is one piece of kind table', () => {
  const pieces = splitPieces('| A | B |\n|---|---|\n| 1 | 2 |\n');
  assert.deepEqual(pieces.map((p) => [p.id, p.kind]), [['all', 'table']]);
});
test('a lone code block is one piece of kind code', () => {
  assert.deepEqual(splitPieces('```js\nx\n```').map((p) => [p.id, p.kind]), [['all', 'code']]);
});
test('labels are plain text', () => {
  const s = splitPieces('# Intro\n\nx\n\n## The `render()` **function**\n\ny').find((p) => p.kind === 'section');
  assert.equal(s.label, 'Section: The render() function');
});
