'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { renderHtml, tableToText } = require('../src/core/render');

const source = fs.readFileSync(path.join(__dirname, 'fixtures/source.md'), 'utf8');

test('wraps output in a marker div', () => {
  const html = renderHtml('Hello');
  assert.ok(html.startsWith('<div data-clean-paste="1">'), html);
  assert.ok(html.endsWith('</div>'), html);
  assert.ok(html.includes('<p>Hello</p>'));
});

test('renders headings, bold, inline code and links', () => {
  const html = renderHtml('## Title\n\nSome **bold** and `code` and [a](https://x.y).');
  assert.match(html, /<h2>Title<\/h2>/);
  assert.match(html, /<strong>bold<\/strong>/);
  assert.match(html, /<code>code<\/code>/);
  assert.match(html, /<a href="https:\/\/x\.y">a<\/a>/);
});

test('renders GFM tables as plain <table>', () => {
  const html = renderHtml(source);
  assert.match(html, /<table>/);
  assert.match(html, /<th>Plan<\/th>/);
  assert.match(html, /<td>Free<\/td>/);
  assert.match(html, /<td>Small teams that need shared workspaces and admin controls<\/td>/);
});

test('emits no style attributes and only language classes', () => {
  const html = renderHtml(source);
  assert.doesNotMatch(html, /style=/);
  const classes = html.match(/class="[^"]*"/g) || [];
  for (const c of classes) assert.match(c, /^class="language-[\w+#-]+"$/);
  assert.match(html, /<pre><code class="language-python">/);
});

test('escapes raw HTML instead of passing it through', () => {
  const html = renderHtml('<script>alert(1)</script>\n\nhi <b>x</b>');
  assert.doesNotMatch(html, /<script/);
  assert.doesNotMatch(html, /<b>/);
  assert.match(html, /&lt;script&gt;/);
});

test('tableToText aligns columns', () => {
  assert.equal(
    tableToText('| A | Bee |\n|---|---|\n| 1 | 2 |'),
    'A | Bee\n--+----\n1 | 2'
  );
});

test("tables: 'text' renders tables as preformatted text", () => {
  const html = renderHtml('Intro\n\n| A | Bee |\n|---|---|\n| 1 | 2 |', { tables: 'text' });
  assert.doesNotMatch(html, /<table/);
  assert.ok(html.includes('<pre><code>A | Bee\n--+----\n1 | 2</code></pre>'), html);
  assert.ok(html.includes('<p>Intro</p>'));
});

test('unsafe link and image urls are dropped', () => {
  const html = renderHtml('[x](javascript:alert(1)) [y](https://ok.com) ![pic](javascript:z) [m](mailto:a@b.c)');
  assert.doesNotMatch(html, /javascript:/);
  assert.match(html, /<a href="https:\/\/ok\.com">y<\/a>/);
  assert.match(html, /<a href="mailto:a@b\.c">m<\/a>/);
  assert.match(html, />x /);
  assert.match(html, /pic/);
});
