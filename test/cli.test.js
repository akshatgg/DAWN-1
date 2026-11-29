'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');

const root = path.join(__dirname, '..');
const run = (args) => execFileSync(process.execPath, ['bin/convert.js', ...args], { cwd: root, encoding: 'utf8' });

test('cli repairs terminal text to markdown', () => {
  const out = run(['--text', 'test/fixtures/agy-terminal.txt', '--out', 'markdown']);
  assert.match(out, /^\| Plan \| Price \| Best for \|$/m);
});
test('cli lists pieces as json', () => {
  const pieces = JSON.parse(run(['--text', 'test/fixtures/source.md', '--out', 'pieces']));
  assert.deepEqual(pieces.map((p) => p.id), ['all', 'table-1', 'section-1', 'code-1']);
});
test('cli renders html for a chosen piece', () => {
  const out = run(['--html', 'test/fixtures/claude-web-selection.html', '--piece', 'table-1']);
  assert.match(out, /^<div data-clean-paste="1"><table>/);
});
test('cli exits 2 for unknown piece', () => {
  const r = spawnSync(process.execPath, ['bin/convert.js', '--text', 'test/fixtures/source.md', '--piece', 'nope'], { cwd: root });
  assert.equal(r.status, 2);
});
