'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createClipboardWatcher } = require('../src/app/clipboard-watcher');

function setup({ text = 'a', html = '', convert = () => ({ html: '<div data-clean-paste="1">A</div>', text }), enabled = true } = {}) {
  const state = { text, html, writes: [], enabled, away: false, reads: 0 };
  const w = createClipboardWatcher({
    readText: async () => { state.reads += 1; return state.text; },
    readHTML: async () => state.html,
    write: async (d) => { state.writes.push(d); state.html = d.html; },
    convert,
    isEnabled: () => state.enabled,
    isAway: () => state.away,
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
test('default poll interval is 150ms', async () => {
  let ms = null;
  const w = createClipboardWatcher({
    readText: async () => 'x', readHTML: async () => '', write: async () => {},
    convert: () => null, isEnabled: () => true,
    setIntervalImpl: (fn, t) => { ms = t; return 1; }, clearIntervalImpl: () => {},
  });
  await w.start();
  assert.equal(ms, 150);
});
test('re-adds formatting when another app rewrites the same text', async () => {
  const { w, state } = setup({ text: 'old' });
  await w.start();
  state.text = '## new';
  assert.equal(await w.tick(), 'converted');
  state.html = '';
  const results = [];
  for (let i = 0; i < 4; i++) results.push(await w.tick());
  assert.ok(results.includes('reconverted'), results.join(','));
  assert.equal(state.writes.length, 2);
});
test('gives up after 3 re-adds of the same text', async () => {
  const { w, state } = setup({ text: 'old' });
  await w.start();
  state.text = '## new';
  await w.tick();
  let re = 0;
  for (let i = 0; i < 40; i++) {
    state.html = '';
    if ((await w.tick()) === 'reconverted') re++;
  }
  assert.equal(re, 3);
});
test('no re-add while our html is still there', async () => {
  const { w, state } = setup({ text: 'old' });
  await w.start();
  state.text = '## new';
  await w.tick();
  for (let i = 0; i < 12; i++) assert.equal(await w.tick(), 'same');
  assert.equal(state.writes.length, 1);
});

test('while the user is away the clipboard is not read', async () => {
  const { w, state } = setup({ text: 'old' });
  await w.start();
  const readsBefore = state.reads;
  state.away = true;
  state.text = '## copied by another app';
  assert.equal(await w.tick(), 'away');
  assert.equal(state.reads, readsBefore);
  assert.equal(state.writes.length, 0);
});

test('the first copy after coming back is converted on the next tick', async () => {
  const { w, state } = setup({ text: 'old' });
  await w.start();
  state.away = true;
  assert.equal(await w.tick(), 'away');
  state.away = false;
  state.text = '## first copy back';
  assert.equal(await w.tick(), 'converted');
  assert.equal(state.writes[0].text, '## first copy back');
});
