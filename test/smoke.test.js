'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

test('runtime dependencies load', () => {
  assert.equal(typeof require('marked').marked.parse, 'function');
  assert.equal(typeof require('turndown'), 'function');
  assert.equal(typeof require('turndown-plugin-gfm').gfm, 'function');
});
