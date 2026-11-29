'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { prepare, buildOutput } = require('../src/core/pipeline');

const read = (f) => fs.readFileSync(path.join(__dirname, 'fixtures', f), 'utf8');
const source = read('source.md');

test('markdown input passes through', () => {
  const r = prepare({ text: source, html: '' });
  assert.equal(r.source, 'markdown');
  assert.equal(r.markdown, source);
  assert.equal(r.pieces.length, 4);
});
test('terminal input is repaired', () => {
  const r = prepare({ text: read('agy-terminal.txt') });
  assert.equal(r.source, 'terminal');
  assert.match(r.markdown, /^\| Plan \| Price \| Best for \|$/m);
});
test('html input is converted', () => {
  const r = prepare({ text: 'ignored', html: read('chatgpt-selection.html') });
  assert.equal(r.source, 'html');
  assert.match(r.markdown, /^## Pricing comparison$/m);
});
test('empty input', () => {
  assert.deepEqual(prepare({ text: '', html: '' }), { source: 'empty', markdown: '', pieces: [] });
});
test('buildOutput renders html and keeps markdown text', () => {
  const [all] = prepare({ text: source }).pieces;
  const out = buildOutput(all);
  assert.match(out.html, /<table>/);
  assert.equal(out.text, source);
});
test('medium mode turns tables into text inside larger pieces', () => {
  const [all] = prepare({ text: source }).pieces;
  const out = buildOutput(all, { medium: true });
  assert.doesNotMatch(out.html, /<table/);
  assert.match(out.html, /<pre><code>Plan \| Price/);
});
test('medium mode sends a lone table to the image path', () => {
  const table = prepare({ text: source }).pieces.find((p) => p.kind === 'table');
  assert.deepEqual(buildOutput(table, { medium: true }), {
    html: null, text: table.markdown, imageTableMarkdown: table.markdown,
  });
});

test('CRLF text is normalised and does not duplicate pieces', () => {
  const r = prepare({ text: '# Title\r\n\r\nBody' });
  assert.equal(r.markdown, '# Title\n\nBody');
  assert.deepEqual(r.pieces.map((p) => p.id), ['all']);
});
test('a lone table in medium mode goes to the image path', () => {
  const [all] = prepare({ text: '| A | B |\n|---|---|\n| 1 | 2 |' }).pieces;
  assert.ok(buildOutput(all, { medium: true }).imageTableMarkdown);
});
