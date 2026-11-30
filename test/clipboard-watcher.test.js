'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createClipboardWatcher } = require('../src/app/clipboard-watcher');

function setup({ text = 'a', html = '', convert = () => ({ html: '<div data-clean-paste="1">A</div>', text }), enabled = true } = {}) {
  const state = { text, html, writes: [], enabled };
  const w = createClipboardWatcher({
    readText: async () => state.text,
    readHTML: async () => state.html,
    write: async (d) => { state.writes.push(d); },
    convert,
    isEnabled: () => state.enabled,
    setIntervalImpl: () => 1,
    clearIntervalImpl: () => {},
  });
  return { w, state };
}

test('start primes with the current clipboard and does not rewrite it', async () => {
  const { w, state } = setup({ text: 'already there' });
  await w.start();
  assert.equal(await w.tick(), 'same');
  assert.equal(state.writes.length, 0);
});
test('a new copy is converted once', async () => {
  const { w, state } = setup({ text: 'old' });
  await w.start();
  state.text = '## new';
  assert.equal(await w.tick(), 'converted');
  assert.match(state.writes[0].html, /^<meta charset="utf-8"><div data-clean-paste="1">/);
  assert.equal(state.writes[0].text, '## new');
  assert.equal(await w.tick(), 'same');
});
test('skips when convert returns null and when disabled', async () => {
  const { w, state } = setup({ text: 'old', convert: () => null });
  await w.start();
  state.text = 'plain';
  assert.equal(await w.tick(), 'skipped');
  state.enabled = false;
  state.text = 'other';
  assert.equal(await w.tick(), 'disabled');
});
test('errors never throw', async () => {
  const { w, state } = setup({ text: 'old', convert: () => { throw new Error('boom'); } });
  await w.start();
  state.text = 'new';
  assert.equal(await w.tick(), 'error');
});
