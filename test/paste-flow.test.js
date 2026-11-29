'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { runPasteFlow } = require('../src/app/paste-flow');

const source = fs.readFileSync(path.join(__dirname, 'fixtures/source.md'), 'utf8');

function harness({ text = '', html = '', pick = null, medium = false, pasteFails = false } = {}) {
  const log = { writes: [], notes: [], pickerCalls: [], saved: [], pastes: 0, images: [] };
  const deps = {
    clipboard: { readText: () => text, readHTML: () => html, write: (d) => log.writes.push(d) },
    showPicker: async (pieces, m) => { log.pickerCalls.push([pieces, m]); return pick; },
    sendPaste: async () => { log.pastes++; if (pasteFails) throw new Error('denied'); },
    renderTableImage: async (md) => { log.images.push(md); return { fake: 'image' }; },
    notify: (m) => log.notes.push(m),
    settings: { shortcut: 'Control+Command+V', medium, openAtLogin: false },
    saveSettings: (s) => log.saved.push(s),
    platform: 'darwin',
  };
  return { deps, log };
}

test('empty clipboard notifies and stops', async () => {
  const { deps, log } = harness();
  assert.equal(await runPasteFlow(deps), 'empty');
  assert.match(log.notes[0], /Nothing to paste/);
  assert.equal(log.writes.length, 0);
});

test('single piece skips the picker and pastes', async () => {
  const { deps, log } = harness({ text: 'Some **bold** text' });
  assert.equal(await runPasteFlow(deps), 'pasted');
  assert.equal(log.pickerCalls.length, 0);
  assert.match(log.writes[0].html, /^<meta charset="utf-8"><div data-clean-paste="1">/);
  assert.match(log.writes[0].html, /<strong>bold<\/strong>/);
  assert.equal(log.writes[0].text, 'Some **bold** text');
  assert.equal(log.pastes, 1);
});

test('empty table image falls back to text', async () => {
  const { deps, log } = harness({ text: source, pick: { id: 'table-1', medium: true } });
  deps.renderTableImage = async () => ({ isEmpty: () => true });
  assert.equal(await runPasteFlow(deps), 'pasted');
  assert.match(log.writes[0].html, /<pre><code>Plan \| Price/);
  assert.match(log.notes.join('\n'), /as text/);
});

test('multi piece uses the picker choice', async () => {
  const { deps, log } = harness({ text: source, pick: { id: 'table-1', medium: false } });
  assert.equal(await runPasteFlow(deps), 'pasted');
  assert.deepEqual(log.pickerCalls[0][0].map((p) => p.id), ['all', 'table-1', 'section-1', 'code-1']);
  assert.equal(log.pickerCalls[0][0][0].markdown, undefined);
  assert.match(log.writes[0].html, /<table>/);
  assert.doesNotMatch(log.writes[0].html, /Steps/);
});

test('cancel does nothing', async () => {
  const { deps, log } = harness({ text: source, pick: null });
  assert.equal(await runPasteFlow(deps), 'cancelled');
  assert.equal(log.writes.length, 0);
  assert.equal(log.pastes, 0);
});

test('medium table goes to image and setting is saved', async () => {
  const { deps, log } = harness({ text: source, pick: { id: 'table-1', medium: true } });
  assert.equal(await runPasteFlow(deps), 'pasted');
  assert.ok(log.images[0].startsWith('| Plan |'));
  assert.deepEqual(log.writes[0].image, { fake: 'image' });
  assert.equal(log.writes[0].text, undefined);
  assert.equal(log.writes[0].html, undefined);
  assert.equal(log.saved[0].medium, true);
});

test('paste failure leaves formatted clipboard and tells the user', async () => {
  const { deps, log } = harness({ text: 'Some **bold** text', pasteFails: true });
  assert.equal(await runPasteFlow(deps), 'copied');
  assert.equal(log.writes.length, 1);
  assert.match(log.notes[0], /press Cmd\+V/);
});
