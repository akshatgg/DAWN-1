'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createClipboardAdapter } = require('../src/app/clipboard-adapter');

class FakeItem {
  constructor(rec) { this.rec = rec; this.types = Object.keys(rec); }
  async getType(t) {
    if (!(t in this.rec)) throw new Error('missing ' + t);
    const v = this.rec[t];
    return typeof v === 'string' ? new Blob([v], { type: t }) : v;
  }
}
function fake(items = [], { readFails = false } = {}) {
  const state = { written: null, text: null };
  return {
    state,
    readText: async () => 'plain',
    read: async () => { if (readFails) throw new Error('boom'); return items; },
    write: async (arr) => { state.written = arr; },
    writeText: async (t) => { state.text = t; },
  };
}

test('readHTML returns the text/html payload', async () => {
  const a = createClipboardAdapter(fake([new FakeItem({ 'text/plain': 'x', 'text/html': '<p>x</p>' })]), FakeItem);
  assert.equal(await a.readHTML(), '<p>x</p>');
  assert.equal(await a.readText(), 'plain');
});
test('readHTML is empty when there is no html or read fails', async () => {
  assert.equal(await createClipboardAdapter(fake([new FakeItem({ 'text/plain': 'x' })]), FakeItem).readHTML(), '');
  assert.equal(await createClipboardAdapter(fake([], { readFails: true }), FakeItem).readHTML(), '');
});
test('write puts html and text in one item', async () => {
  const cb = fake();
  await createClipboardAdapter(cb, FakeItem).write({ html: '<p>x</p>', text: 'x' });
  assert.equal(cb.state.written.length, 1);
  const [item] = cb.state.written;
  assert.deepEqual([...item.types].sort(), ['text/html', 'text/plain']);
  assert.equal(await (await item.getType('text/html')).text(), '<p>x</p>');
});
test('write image only as png', async () => {
  const cb = fake();
  await createClipboardAdapter(cb, FakeItem).write({ image: { toPNG: () => Buffer.from([1, 2, 3]) } });
  const [item] = cb.state.written;
  assert.deepEqual(item.types, ['image/png']);
  const blob = await item.getType('image/png');
  assert.equal(blob.type, 'image/png');
  assert.deepEqual([...new Uint8Array(await blob.arrayBuffer())], [1, 2, 3]);
});
test('writeText delegates', async () => {
  const cb = fake();
  await createClipboardAdapter(cb, FakeItem).writeText('hi');
  assert.equal(cb.state.text, 'hi');
});
