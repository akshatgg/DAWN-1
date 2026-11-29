'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { detectSource } = require('../src/core/detect');

const read = (f) => fs.readFileSync(path.join(__dirname, 'fixtures', f), 'utf8');

test('recognises our own output', () => {
  assert.equal(detectSource({ text: '**x**', html: '<div data-clean-paste="1"><strong>x</strong></div>' }), 'ours');
});
test('empty clipboard', () => {
  assert.equal(detectSource({ text: '  \n', html: '' }), 'empty');
  assert.equal(detectSource({}), 'empty');
});
test('terminal drawings', () => {
  assert.equal(detectSource({ text: read('claude-code-terminal.txt') }), 'terminal');
  assert.equal(detectSource({ text: read('agy-terminal.txt') }), 'terminal');
});
test('box characters inside fenced code are still markdown', () => {
  assert.equal(detectSource({ text: '## Tree\n\n```\nsrc\n├── a.js\n└── b.js\n```' }), 'markdown');
});
test('indented terminal text without tables is terminal', () => {
  assert.equal(detectSource({ text: '  Steps\n\n  1. One\n      • two' }), 'terminal');
});
test('terminal wins over html from terminals that also copy html', () => {
  assert.equal(detectSource({ text: read('claude-code-terminal.txt'), html: '<pre>x</pre>' }), 'terminal');
});
test('site html', () => {
  assert.equal(detectSource({ text: 'whatever', html: read('chatgpt-selection.html') }), 'html');
  assert.equal(detectSource({ text: 'whatever', html: read('claude-web-selection.html') }), 'html');
});
test('markdown text', () => {
  assert.equal(detectSource({ text: read('source.md'), html: '' }), 'markdown');
  assert.equal(detectSource({ text: '# Hi', html: '<meta charset="utf-8"><div><span># Hi</span></div>' }), 'markdown');
});

test('web html with a tree code block stays html', () => {
  assert.equal(detectSource({ text: 'Layout\nsrc/\n├── core/', html: '<p>Layout</p><pre><code>src/\n├── core/</code></pre>' }), 'html');
});
test('tilde fences and fences inside lists are ignored', () => {
  assert.equal(detectSource({ text: '## Tree\n\n~~~\nsrc\n├── a.js\n~~~' }), 'markdown');
  assert.equal(detectSource({ text: '1. Layout:\n   ```\n   src\n   └── a.js\n   ```' }), 'markdown');
});
test('windows claude code marker is terminal', () => {
  assert.equal(detectSource({ text: '● Done it.\n  more text here' }), 'terminal');
});
test('terminal copy whose first line has no indent is terminal', () => {
  assert.equal(detectSource({ text: 'Steps\n\n  1. One\n      • two' }), 'terminal');
});
