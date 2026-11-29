'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { htmlToMarkdown } = require('../src/core/html-to-markdown');

const read = (f) => fs.readFileSync(path.join(__dirname, 'fixtures', f), 'utf8');
const CODE = '```python\ndef hello(name):\n    return f"Hello, {name}!"\n```';

function commonChecks(md) {
  assert.match(md, /^## Pricing comparison$/m);
  assert.match(md, /Here is a \*\*quick summary\*\* of the three plans, with `inline code` and a \[link\]\(https:\/\/example\.com\)\./);
  assert.match(md, /^\| Plan \| Price \| Best for \|$/m);
  assert.match(md, /^\| Free \| \$0 \| Trying the product out for a few days before deciding whether it is worth paying for \|$/m);
  assert.match(md, /^\| Team \| \$50\/month \| Small teams that need shared workspaces and admin controls \|$/m);
  assert.match(md, /^### Steps$/m);
  assert.match(md, /^1\. Copy the reply$/m);
  assert.match(md, /^2\. Press the shortcut$/m);
  assert.match(md, /^ {3}- nested bullet one$/m);
  assert.match(md, /^3\. Done$/m);
  assert.ok(md.includes(CODE), md);
  assert.match(md, /^> A short quote line\.$/m);
  assert.doesNotMatch(md, /Copy code|Copy to clipboard/);
  assert.doesNotMatch(md, /^python$/m);
  assert.doesNotMatch(md, /rgb\(|style=|class=/);
}

test('ChatGPT web selection becomes clean markdown', () => {
  const md = htmlToMarkdown(read('chatgpt-selection.html'));
  commonChecks(md);
  assert.match(md, /Einstein said \$E = mc\^2\$\./);
});

test('Claude web selection becomes clean markdown', () => {
  commonChecks(htmlToMarkdown(read('claude-web-selection.html')));
});

test('plain span HTML becomes plain text', () => {
  assert.equal(htmlToMarkdown('<meta charset="utf-8"><span>plain</span>'), 'plain');
});

test('language-label rule keeps real words that equal the language', () => {
  const md = htmlToMarkdown('<div><p>Install <code>python</code> first.</p><div>python</div><pre><code class="language-python">x=1</code></pre></div>');
  assert.match(md, /Install `python` first\./);
  assert.ok(md.includes('```python\nx=1\n```'));
  assert.doesNotMatch(md, /^python$/m);
});

test('pipes inside html table cells are escaped', () => {
  const md = htmlToMarkdown('<table><thead><tr><th>A</th><th>B</th></tr></thead><tbody><tr><td><code>a | b</code></td><td>x|y</td></tr></tbody></table>');
  assert.match(md, /^\| `a \\\| b` \| x\\\|y \|$/m);
});
test('google docs wrapper does not add stray bold', () => {
  const md = htmlToMarkdown('<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-abc"><p dir="ltr"><span style="font-weight:700;">Bold</span><span> plain </span><span style="font-style:italic;">it</span></p></b>');
  assert.equal(md, '**Bold** plain *it*');
});
test('blank lines inside code blocks survive', () => {
  assert.equal(htmlToMarkdown('<pre><code>a\n\n\n\nb</code></pre>'), '```\na\n\n\n\nb\n```');
});
