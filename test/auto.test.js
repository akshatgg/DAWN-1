'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { autoConvert } = require('../src/core/auto');

const read = (f) => fs.readFileSync(path.join(__dirname, 'fixtures', f), 'utf8');

test('terminal copy gets html, original text kept', () => {
  const text = read('claude-code-terminal.txt');
  const out = autoConvert({ text });
  assert.match(out.html, /data-clean-paste="1"/);
  assert.match(out.html, /<table>/);
  assert.equal(out.text, text);
});
test('markdown text copy (/copy) gets html', () => {
  const text = read('source.md');
  const out = autoConvert({ text });
  assert.match(out.html, /<h2>Pricing comparison<\/h2>/);
  assert.equal(out.text, text);
});
test('chatgpt and claude web html is cleaned', () => {
  assert.match(autoConvert({ text: 'x', html: read('chatgpt-selection.html') }).html, /<table>/);
  assert.match(autoConvert({ text: 'x', html: read('claude-web-selection.html') }).html, /<table>/);
});
test('ordinary copies are left alone', () => {
  assert.equal(autoConvert({ text: 'just a normal sentence.' }), null);
  assert.equal(autoConvert({ text: 'const a = **b**;', html: '<div><span>const a = **b**;</span></div>' }), null);
  assert.equal(autoConvert({ text: 'Hello', html: '<p class="article">Hello <b>there</b></p>' }), null);
  assert.equal(autoConvert({ text: '- one item only' }), null);
  assert.equal(autoConvert({ text: '', html: '' }), null);
  assert.equal(autoConvert({ text: '**x**', html: '<div data-clean-paste="1"><strong>x</strong></div>' }), null);
});
test('medium mode renders tables as text', () => {
  const out = autoConvert({ text: read('source.md'), medium: true });
  assert.doesNotMatch(out.html, /<table/);
});
